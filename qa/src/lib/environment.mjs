import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { config } from '../../config/qa.config.mjs';
import { probe } from './http.mjs';
import { readJson } from './fs-utils.mjs';

function run(command, args, cwd) {
  try {
    return {
      ok: true,
      stdout: execFileSync(command, args, {
        cwd,
        encoding: 'utf8',
        timeout: 20000,
        maxBuffer: 30 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe']
      }).toString(),
      error: ''
    };
  } catch (error) {
    return {
      ok: false,
      stdout: String(error?.stdout ?? ''),
      error: String(error?.stderr ?? error?.message ?? error)
    };
  }
}

function countStatus(lines) {
  const summary = {
    modified: 0,
    staged: 0,
    deleted: 0,
    untracked: 0,
    renamed: 0,
    other: 0,
    total: 0
  };
  for (const line of lines) {
    if (!line || line.startsWith('##')) continue;
    summary.total += 1;
    const code = line.slice(0, 2);
    if (code === '??') summary.untracked += 1;
    else if (code.includes('D')) summary.deleted += 1;
    else if (code.includes('R')) summary.renamed += 1;
    else if (code === 'M ' || code === 'A ' || code === 'MM') summary.staged += 1;
    else if (code.includes('M')) summary.modified += 1;
    else summary.other += 1;
  }
  return summary;
}

export function collectGitState(repoRoot = config.repoRoot) {
  const remote = run('git', ['remote', '-v'], repoRoot);
  const branch = run('git', ['branch', '--show-current'], repoRoot);
  const status = run('git', ['status', '--short', '--branch'], repoRoot);
  const head = run('git', ['rev-parse', 'HEAD'], repoRoot);
  const lastCommit = run('git', ['log', '-1', '--format=%H%n%cI%n%s'], repoRoot);
  const statusText = status.ok ? status.stdout : status.error;
  const lines = statusText.split(/\r?\n/).filter(Boolean);
  const counts = countStatus(lines);
  const firstLine = lines.find((line) => line.startsWith('##')) ?? '';
  const aheadBehind = /\[(.+?)\]/.exec(firstLine)?.[1] ?? '';
  const commitParts = lastCommit.ok ? lastCommit.stdout.trim().split('\n') : [];
  return {
    remote: remote.ok ? remote.stdout.trim() : '',
    remoteError: remote.ok ? '' : remote.error.trim(),
    branch: branch.ok ? branch.stdout.trim() : '',
    branchError: branch.ok ? '' : branch.error.trim(),
    statusFirstLine: firstLine,
    aheadBehind,
    head: head.ok ? head.stdout.trim() : '',
    lastCommit: {
      hash: commitParts[0] ?? '',
      committedAt: commitParts[1] ?? '',
      subject: commitParts.slice(2).join(' ') ?? ''
    },
    dirty: counts.total > 0,
    counts,
    statusPreview: lines.slice(0, 120).join('\n'),
    statusTruncated: lines.length > 120,
    statusLinesTotal: lines.length,
    checkedAt: new Date().toISOString(),
    note: 'Read-only Git inspection. No reset, clean, checkout, restore, stash, pull, merge, commit or push was performed.'
  };
}

function playwrightVersion() {
  const pkg = readJson(path.join(config.qaRoot, 'node_modules', 'playwright', 'package.json'), null);
  if (pkg?.version) return pkg.version;
  const own = readJson(path.join(config.qaRoot, 'package.json'), null);
  return own?.dependencies?.playwright ?? own?.devDependencies?.playwright ?? 'unknown';
}

function diskUsage(dir) {
  try {
    const stat = fs.statfsSync(dir);
    const total = Number(stat.blocks) * Number(stat.bsize);
    const free = Number(stat.bavail) * Number(stat.bsize);
    return {
      totalBytes: total,
      freeBytes: free,
      freeGb: Math.round((free / 1024 ** 3) * 10) / 10
    };
  } catch {
    return { totalBytes: 0, freeBytes: 0, freeGb: 0 };
  }
}

async function cdpVersion() {
  if (!config.cdpUrl) return null;
  try {
    const response = await fetch(`${config.cdpUrl.replace(/\/+$/, '')}/json/version`, {
      signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) return null;
    const json = await response.json();
    return {
      browser: json.Browser ?? '',
      protocolVersion: json['Protocol-Version'] ?? '',
      userAgent: json['User-Agent'] ?? ''
    };
  } catch {
    return null;
  }
}

function cpuCount() {
  try {
    const available = typeof os.availableParallelism === 'function' ? os.availableParallelism() : 0;
    if (available > 0) return available;
  } catch {
    // Fall through to os.cpus().
  }
  return os.cpus().length;
}

export async function collectEnvironment({ fixtures, browserInfo = null } = {}) {
  const npm = run('npm', ['--version'], config.repoRoot);
  const git = run('git', ['--version'], config.repoRoot);
  const cdp = await cdpVersion();
  const memoryTotal = os.totalmem();
  const memoryFree = os.freemem();
  return {
    collectedAt: new Date().toISOString(),
    target: {
      localBaseUrl: config.baseUrl,
      productionBaseUrl: config.productionBaseUrl,
      functionalLocale: config.locales.functional
    },
    runtime: {
      node: process.version,
      npm: npm.ok ? npm.stdout.trim() : 'unknown',
      git: git.ok ? git.stdout.trim() : 'unknown',
      playwright: playwrightVersion(),
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      cpus: cpuCount(),
      memoryTotalMb: Math.round(memoryTotal / 1024 / 1024),
      memoryFreeMb: Math.round(memoryFree / 1024 / 1024),
      disk: diskUsage(config.repoRoot)
    },
    termux: {
      isTermux: String(process.env.PREFIX ?? '').includes('com.termux'),
      version: process.env.TERMUX_VERSION ?? '',
      prefix: process.env.PREFIX ?? '',
      headlessShellPath: path.join(process.env.PREFIX ?? '', 'bin', 'headless_shell')
    },
    browser: {
      mode: browserInfo?.mode ?? 'not-started',
      cdpUrl: browserInfo?.cdpUrl ?? config.cdpUrl,
      version: browserInfo?.version ?? cdp?.browser ?? '',
      userAgent: cdp?.userAgent ?? '',
      protocolVersion: cdp?.protocolVersion ?? ''
    },
    data: {
      available: Boolean(fixtures?.available),
      counts: fixtures?.dataPresent ?? {},
      normalizedMeta: fixtures?.meta ?? null
    },
    limits: {
      crawl: config.crawl,
      request: {
        timeoutMs: config.request.timeoutMs,
        retries: config.request.retries,
        rateLimitMs: config.request.rateLimitMs
      },
      thresholds: config.thresholds
    },
    safety: {
      productionWrites: false,
      adminAuthenticatedCrud: false,
      uploadsOrImports: false,
      realAccounts: false,
      stressTesting: false,
      secretsIncluded: false
    }
  };
}

export async function preflight(baseUrl, logger) {
  const urls = [`${baseUrl}/`, `${baseUrl}/characters`];
  const probes = [];
  for (const url of urls) {
    const result = await probe(url, { timeoutMs: 15000, retries: 0, redirect: 'follow', maxBytes: 250_000 });
    probes.push({
      url,
      status: result.status,
      durationMs: result.durationMs,
      contentType: result.headers['content-type'] ?? '',
      title: /<title[^>]*>([\s\S]*?)<\/title>/i.exec(result.text)?.[1]?.replace(/\s+/g, ' ').trim() ?? '',
      bytes: result.bytes,
      error: result.error
    });
    logger?.info('Preflight probe', { url, status: result.status, durationMs: result.durationMs });
  }
  const failures = probes.filter((item) => item.status !== 200);
  return {
    ok: failures.length === 0,
    checkedAt: new Date().toISOString(),
    baseUrl,
    probes,
    failures
  };
}
