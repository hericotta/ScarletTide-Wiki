import { config } from '../../config/qa.config.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function headersToObject(headers) {
  const output = {};
  for (const [key, value] of headers.entries()) output[key.toLowerCase()] = value;
  return output;
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return String(value ?? '');
  }
}

export async function probe(url, options = {}) {
  const {
    method = 'GET',
    timeoutMs = config.request.timeoutMs,
    redirect = 'manual',
    headers = {},
    body,
    retries = config.request.retries,
    maxBytes = 5_000_000,
    readBody = true
  } = options;

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const started = Date.now();
    try {
      const response = await fetch(url, {
        method,
        redirect,
        headers: {
          'user-agent': config.request.userAgent,
          accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
          ...headers
        },
        body,
        signal: AbortSignal.timeout(timeoutMs)
      });
      const durationMs = Date.now() - started;
      const responseHeaders = headersToObject(response.headers);
      let text = '';
      let bytes = 0;
      if (readBody) {
        const buffer = await response.arrayBuffer();
        bytes = buffer.byteLength;
        if (bytes <= maxBytes) text = new TextDecoder().decode(buffer);
        else text = `[body omitted: ${bytes} bytes]`;
      }
      let json = null;
      if (text && (responseHeaders['content-type'] || '').includes('json')) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }
      return {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        text,
        bytes,
        json,
        durationMs,
        url: safeUrl(url),
        finalUrl: safeUrl(response.url || url),
        redirected: response.redirected,
        attempts: attempt + 1,
        error: null
      };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(400 * (attempt + 1));
    }
  }

  return {
    ok: false,
    status: 0,
    statusText: 'NETWORK_ERROR',
    headers: {},
    text: '',
    bytes: 0,
    json: null,
    durationMs: 0,
    url: safeUrl(url),
    finalUrl: safeUrl(url),
    redirected: false,
    attempts: retries + 1,
    error: lastError instanceof Error ? lastError.message : String(lastError)
  };
}

export function createHttpClient(logger) {
  let lastRequestAt = 0;

  return async function get(url, options = {}) {
    const elapsed = Date.now() - lastRequestAt;
    const wait = Math.max(0, config.request.rateLimitMs - elapsed);
    if (wait) await sleep(wait);
    lastRequestAt = Date.now();
    const result = await probe(url, options);
    logger?.debug(`${options.method || 'GET'} ${result.status} ${result.url}`, {
      durationMs: result.durationMs,
      bytes: result.bytes
    });
    return result;
  };
}

export function extractHtmlTitle(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}
