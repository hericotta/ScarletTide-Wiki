export class QAAssertionError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'QAAssertionError';
    this.details = details;
    this.retryable = false;
  }
}

export function assert(condition, message, details = {}) {
  if (!condition) throw new QAAssertionError(message, details);
}

export function assertEqual(actual, expected, message) {
  assert(
    actual === expected,
    message || `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    { expected, actual }
  );
}

export function assertNotEqual(actual, unexpected, message) {
  assert(
    actual !== unexpected,
    message || `Expected value to differ from ${JSON.stringify(unexpected)}`,
    { unexpected, actual }
  );
}

export function assertIncludes(haystack, needle, message) {
  assert(
    String(haystack ?? '').includes(needle),
    message || `Expected ${JSON.stringify(needle)} in ${JSON.stringify(String(haystack).slice(0, 300))}`,
    { needle, haystack: String(haystack ?? '').slice(0, 1000) }
  );
}

export function assertNotIncludes(haystack, needle, message) {
  assert(
    !String(haystack ?? '').includes(needle),
    message || `Expected ${JSON.stringify(needle)} to be absent`,
    { needle, haystack: String(haystack ?? '').slice(0, 1000) }
  );
}

export function assertMatch(value, regex, message) {
  assert(
    regex.test(String(value ?? '')),
    message || `Expected ${JSON.stringify(String(value).slice(0, 300))} to match ${regex}`,
    { regex: String(regex), value: String(value ?? '').slice(0, 1000) }
  );
}

export function assertGreater(actual, minimum, message) {
  assert(
    Number(actual) > Number(minimum),
    message || `Expected ${actual} to be greater than ${minimum}`,
    { actual, minimum }
  );
}

export function assertAtLeast(actual, minimum, message) {
  assert(
    Number(actual) >= Number(minimum),
    message || `Expected ${actual} to be at least ${minimum}`,
    { actual, minimum }
  );
}

export function isRetryableError(error) {
  if (!error || error.name === 'QAAssertionError' || error.retryable === false) return false;
  const message = String(error.message || '');
  return /Timeout|timed out|net::|ERR_|Target closed|Navigation failed|ECONN|socket hang up/i.test(message);
}
