const SECRET_KEY = /^(?:password|passwd|secret|token|access[_-]?token|refresh[_-]?token|api[_-]?key|authorization|cookie|set-cookie|admin[_-]?session|session|private[_-]?key)$/i;

export function redactString(value) {
  return String(value ?? '')
    .replace(/(ADMIN_[A-Z0-9_]+)\s*=\s*[^\s"'`]+/g, '$1=[REDACTED]')
    .replace(
      /((?:password|passwd|secret|token|api[_-]?key|authorization|cookie|session)\s*[:=]\s*)([^\s"'`<>]{3,})/gi,
      '$1[REDACTED]'
    )
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:token|key|secret|password|auth|session)=)[^&#\s]+/gi, '$1[REDACTED]');
}

export function redactSecrets(value, depth = 0) {
  if (depth > 12 || value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, depth + 1));
  if (typeof value === 'object') {
    if (value instanceof Error) {
      return { name: value.name, message: redactString(value.message), stack: redactString(value.stack) };
    }
    const output = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = SECRET_KEY.test(key) ? '[REDACTED]' : redactSecrets(item, depth + 1);
    }
    return output;
  }
  return redactString(value);
}

export function safeJson(value) {
  try {
    return JSON.stringify(redactSecrets(value), null, 2);
  } catch {
    return JSON.stringify({ error: 'unserializable value' }, null, 2);
  }
}
