import fs from 'node:fs';
import path from 'node:path';

let stream = null;
let currentLogFile = '';

export function initLogger(logFile) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  currentLogFile = logFile;
  stream = fs.createWriteStream(logFile, { flags: 'a' });
}

export function closeLogger() {
  stream?.end();
  stream = null;
}

function write(level, scope, message, meta) {
  const timestamp = new Date().toISOString();
  const detail = meta === undefined ? '' : ` ${safeJson(meta)}`;
  const line = `[${timestamp}] ${level.toUpperCase().padEnd(5)} ${scope ? `[${scope}] ` : ''}${message}${detail}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
  stream?.write(`${line}\n`);
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return '"[unserializable]"';
  }
}

export function createLogger(scope = '') {
  return {
    debug: (message, meta) => write('debug', scope, message, meta),
    info: (message, meta) => write('info', scope, message, meta),
    warn: (message, meta) => write('warn', scope, message, meta),
    error: (message, meta) => write('error', scope, message, meta),
    child: (childScope) => createLogger(scope ? `${scope}:${childScope}` : childScope)
  };
}

export function logFilePath() {
  return currentLogFile;
}
