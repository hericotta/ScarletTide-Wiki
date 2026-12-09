/**
 * Provider-independent domain/tunnel configuration for Sisyphus-Deck.
 * Pure helpers shared by the check scripts, tunnel adapter and DNS adapter.
 * No secrets are handled here: credentials are referenced by file path only.
 */

export const LEGACY_PUBLIC_BASE_URL = 'https://sisyphus.share.zrok.io';
export const DEFAULT_TUNNEL_ORIGIN_URL = 'http://127.0.0.1:3001';
export const KNOWN_TUNNEL_PROVIDERS = ['cloudflare', 'zrok', 'none'];
export const KNOWN_DNS_PROVIDERS = ['cloudflare', 'generic', 'none'];

function parseHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function isLoopbackHostname(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
}

export function stripTrailingSlash(value) {
  return String(value).replace(/\/+$/, '');
}

/**
 * Resolve effective domain configuration from an env-like object.
 * Missing PUBLIC_* URLs fall back to PUBLIC_BASE_URL, which itself falls
 * back to the legacy zrok hostname (flagged via `legacyFallback`) so current
 * production keeps working unchanged until a custom domain is delegated.
 */
export function loadDomainConfig(env = process.env) {
  const errors = [];
  const warnings = [];

  const legacyFallback = !env.PUBLIC_BASE_URL;
  const publicBaseUrl = stripTrailingSlash(env.PUBLIC_BASE_URL || LEGACY_PUBLIC_BASE_URL);
  const publicApiUrl = stripTrailingSlash(env.PUBLIC_API_URL || publicBaseUrl);
  const publicAssetUrl = stripTrailingSlash(env.PUBLIC_ASSET_URL || publicBaseUrl);
  const publicStatusUrl = stripTrailingSlash(env.PUBLIC_STATUS_URL || publicBaseUrl);

  const tunnelProvider = (env.TUNNEL_PROVIDER || '').trim().toLowerCase();
  const dnsProvider = (env.DNS_PROVIDER || '').trim().toLowerCase();
  const tunnelOriginUrl = stripTrailingSlash(env.TUNNEL_ORIGIN_URL || DEFAULT_TUNNEL_ORIGIN_URL);

  for (const [name, value] of [
    ['PUBLIC_BASE_URL', publicBaseUrl],
    ['PUBLIC_API_URL', publicApiUrl],
    ['PUBLIC_ASSET_URL', publicAssetUrl],
    ['PUBLIC_STATUS_URL', publicStatusUrl],
    ['TUNNEL_ORIGIN_URL', tunnelOriginUrl]
  ]) {
    if (!parseHttpUrl(value)) errors.push(`${name} is not a valid http(s) URL: ${value}`);
  }

  const baseUrl = parseHttpUrl(publicBaseUrl);
  if (baseUrl && baseUrl.protocol !== 'https:' && !isLoopbackHostname(baseUrl.hostname)) {
    errors.push('PUBLIC_BASE_URL must use https unless it is a loopback URL');
  }

  const originUrl = parseHttpUrl(tunnelOriginUrl);
  if (originUrl && !isLoopbackHostname(originUrl.hostname)) {
    errors.push(`TUNNEL_ORIGIN_URL must stay on loopback, got host ${originUrl.hostname}`);
  }

  if (tunnelProvider && !KNOWN_TUNNEL_PROVIDERS.includes(tunnelProvider)) {
    errors.push(`TUNNEL_PROVIDER must be one of ${KNOWN_TUNNEL_PROVIDERS.join(', ')}`);
  }
  if (dnsProvider && !KNOWN_DNS_PROVIDERS.includes(dnsProvider)) {
    errors.push(`DNS_PROVIDER must be one of ${KNOWN_DNS_PROVIDERS.join(', ')}`);
  }

  if (legacyFallback) {
    warnings.push(
      `PUBLIC_BASE_URL unset; falling back to legacy tunnel hostname ${LEGACY_PUBLIC_BASE_URL}. ` +
        'Set PUBLIC_BASE_URL once a provider-independent domain is delegated.'
    );
  }
  if (baseUrl && /(^|\.)zrok\.io$/.test(baseUrl.hostname)) {
    warnings.push('PUBLIC_BASE_URL is currently a tunnel-provider hostname (branded subdomain).');
  }
  if (baseUrl && /(^|\.)trycloudflare\.com$/.test(baseUrl.hostname)) {
    warnings.push('PUBLIC_BASE_URL is an ephemeral trycloudflare hostname; do not use in production.');
  }

  return {
    publicBaseUrl,
    publicApiUrl,
    publicAssetUrl,
    publicStatusUrl,
    hostname: baseUrl?.hostname ?? '',
    tunnelProvider,
    tunnelOriginUrl,
    tunnelCredentialsFile: env.TUNNEL_CREDENTIALS_FILE || '',
    dnsProvider,
    cloudflareApiTokenFile: env.CLOUDFLARE_API_TOKEN_FILE || '',
    cloudflareZoneId: env.CLOUDFLARE_ZONE_ID || '',
    domainName: env.DOMAIN_NAME || baseUrl?.hostname || '',
    legacyFallback,
    errors,
    warnings
  };
}

export function isBrandedTunnelHostname(hostname) {
  return /(^|\.)zrok\.io$/.test(hostname) || /(^|\.)trycloudflare\.com$/.test(hostname);
}

/** Parse a simple KEY=value env file (no shell expansion, comments allowed). */
export function parseEnvFile(text) {
  const out = {};
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[match[1]] = value;
  }
  return out;
}

/** Redact anything secret-looking from text destined for logs/reports. */
export function redactSecrets(text) {
  return String(text)
    .replace(/(token|secret|password|authorization|api[_-]?key)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED-JWT]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[REDACTED-HEX]');
}
