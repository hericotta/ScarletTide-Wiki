#!/usr/bin/env node
/**
 * Provider-independent tunnel adapter for Sisyphus-Deck.
 *
 * Interface (all providers):
 *   start | stop | status | health | reconnect | rollback | hostname | diagnostics
 *
 * Safety model:
 * - status/health/hostname/diagnostics are read-only and always allowed.
 * - start/stop/reconnect/rollback are PLANS unless both --apply and
 *   DOMAIN_TUNNEL_MUTATION_CONFIRM=1 are present. The credentials file is
 *   referenced by path only and never printed.
 * - zrok start/stop delegate to the existing production supervisors
 *   (no duplicate supervision); cloudflare uses cloudflared when installed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadDomainConfig, redactSecrets } from './domain-config.mjs';

export const TUNNEL_ACTIONS = ['start', 'stop', 'status', 'health', 'reconnect', 'rollback', 'hostname', 'diagnostics'];
const MUTATING = new Set(['start', 'stop', 'reconnect', 'rollback']);

export function cloudflaredBinary(cfg, env = process.env) {
  return env.CLOUDFLARE_TUNNEL_BINARY || cfg.cloudflaredBinary || 'cloudflared';
}

/**
 * Build an execution plan without running anything.
 * Returns { provider, action, executable, args, steps, blocked, blockers, mutating }.
 * `args` may contain credential *file paths* but never credential values.
 */
export function buildTunnelPlan(provider, action, cfg, env = process.env) {
  const steps = [];
  const blockers = [];
  let executable = null;
  let args = [];

  if (provider === 'cloudflare') {
    executable = cloudflaredBinary(cfg, env);
    const tokenFile = cfg.tunnelCredentialsFile;
    if (action === 'start' || action === 'reconnect') {
      if (!tokenFile) blockers.push('TUNNEL_CREDENTIALS_FILE is unset (cloudflared token file outside the repo is required)');
      steps.push(`run cloudflared tunnel (token file: ${tokenFile || '(unset)'}) for origin ${cfg.tunnelOriginUrl}`);
      args = ['tunnel', '--no-autoupdate', 'run'];
      if (action === 'reconnect') steps.push('restart cloudflared process; public hostname and DNS stay unchanged');
    } else if (action === 'stop' || action === 'rollback') {
      steps.push('stop the cloudflared process managed by this adapter (never kill unmatched processes)');
      args = ['tunnel', 'list'];
    } else if (action === 'status' || action === 'diagnostics') {
      steps.push('check cloudflared binary presence and tunnel list (read-only)');
      args = ['tunnel', 'list'];
    }
  } else if (provider === 'zrok') {
    const runtimeDir = env.ZEROERA_RUNTIME_DIR || path.join(process.env.HOME || '', 'ScarletTide-Wiki', '.runtime', 'production');
    const supervisor = path.join(runtimeDir, 'zrok-public-supervisor.sh');
    executable = supervisor;
    if (action === 'start' || action === 'reconnect') {
      steps.push(`delegate start to existing supervisor ${supervisor} (no duplicate tunnel)`);
      args = [];
    } else if (action === 'stop' || action === 'rollback') {
      steps.push(`signal the existing zrok supervisor stop-file under ${runtimeDir} (no duplicate tunnel)`);
      args = [];
    } else {
      steps.push(`inspect supervisor pid files under ${runtimeDir} and probe ${cfg.publicBaseUrl}`);
      args = [];
    }
    if (!fs.existsSync(supervisor)) {
      blockers.push(`zrok supervisor script not found at ${supervisor}`);
    }
  } else {
    blockers.push(`unsupported tunnel provider: ${provider || '(unset)'}`);
  }

  if (action === 'health') steps.push(`probe ${cfg.tunnelOriginUrl} and ${cfg.publicBaseUrl}`);
  if (action === 'hostname') steps.push(`report configured public hostname ${cfg.hostname}`);

  return {
    provider,
    action,
    executable,
    args,
    steps,
    blocked: blockers.length > 0,
    blockers,
    mutating: MUTATING.has(action),
    publicHostname: cfg.hostname,
    originUrl: cfg.tunnelOriginUrl
  };
}

async function probe(url, timeoutMs = 20000) {
  const started = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
    return { url, status: res.status, ms: Date.now() - started };
  } catch (error) {
    return { url, status: 0, ms: Date.now() - started, error: error.name };
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const action = argv.find((a) => TUNNEL_ACTIONS.includes(a)) || 'status';
  const providerArg = argv.find((a) => a.startsWith('--provider='));
  const apply = argv.includes('--apply');
  const json = argv.includes('--json');
  const cfg = loadDomainConfig(process.env);
  const provider = (providerArg ? providerArg.split('=')[1] : cfg.tunnelProvider || '').toLowerCase();

  if (!provider || provider === 'none') {
    console.log(JSON.stringify({ provider: provider || null, action, blocked: true, blockers: ['TUNNEL_PROVIDER is unset or none'] }, null, 2));
    process.exit(2);
  }

  const plan = buildTunnelPlan(provider, action, cfg);

  if (action === 'hostname') {
    console.log(cfg.hostname);
    process.exit(0);
  }

  if (action === 'health') {
    const origin = await probe(`${cfg.tunnelOriginUrl}/`);
    const pub = await probe(`${cfg.publicBaseUrl}/`);
    const result = { provider, action, origin, public: pub, ok: origin.status === 200 && pub.status === 200 };
    console.log(json ? JSON.stringify(result, null, 2) : `${provider} health: origin=${origin.status} public=${pub.status} (${pub.ms}ms)`);
    process.exit(result.ok ? 0 : 2);
  }

  if (MUTATING.has(action)) {
    const confirmed = apply && process.env.DOMAIN_TUNNEL_MUTATION_CONFIRM === '1';
    if (!confirmed) {
      console.log(JSON.stringify({ ...plan, executed: false, note: 'mutation refused: pass --apply and DOMAIN_TUNNEL_MUTATION_CONFIRM=1' }, null, 2));
      process.exit(2);
    }
    if (plan.blocked) {
      console.log(JSON.stringify({ ...plan, executed: false, note: 'blocked by plan blockers' }, null, 2));
      process.exit(2);
    }
    if (provider !== 'cloudflare' || !plan.executable) {
      console.log(JSON.stringify({ ...plan, executed: false, note: 'execution delegated to existing supervisors; not spawned by adapter' }, null, 2));
      process.exit(2);
    }
    const check = spawnSync(plan.executable, ['--version'], { encoding: 'utf8', timeout: 15000 });
    if (check.error) {
      console.log(JSON.stringify({ ...plan, executed: false, note: `binary unavailable: ${redactSecrets(check.error.message)}` }, null, 2));
      process.exit(2);
    }
    const run = spawnSync(plan.executable, plan.args, { encoding: 'utf8', timeout: 30000, env: process.env });
    console.log(JSON.stringify({ ...plan, executed: true, exitCode: run.status, output: redactSecrets((run.stdout || '') + (run.stderr || '')).slice(0, 2000) }, null, 2));
    process.exit(run.status === 0 ? 0 : 1);
  }

  if (action === 'diagnostics') {
    const binary = provider === 'cloudflare' ? cloudflaredBinary(cfg) : 'zrok';
    const found = spawnSync(binary, ['--version'], { encoding: 'utf8', timeout: 10000 });
    console.log(JSON.stringify({
      ...plan,
      binary,
      binaryAvailable: !found.error,
      binaryVersion: found.error ? null : redactSecrets((found.stdout || found.stderr || '').trim().split('\n')[0] || '')
    }, null, 2));
    process.exit(0);
  }

  console.log(json ? JSON.stringify(plan, null, 2) : `${provider} ${action}: ${plan.steps.join('; ')}${plan.blocked ? ` BLOCKED: ${plan.blockers.join('; ')}` : ''}`);
  process.exit(plan.blocked ? 2 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((error) => {
    console.error(redactSecrets(String(error?.stack || error)));
    process.exit(1);
  });
}
