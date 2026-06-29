/**
 * Minimal structured (JSON-lines) logger — zero dependencies. In production
 * this would be swapped for pino, but the shape (level + timestamp + message +
 * structured fields) is the same, so call sites don't change.
 *
 * Stays silent under tests (`NODE_ENV=test`) to keep Jest output clean, unless
 * `LOG_LEVEL` is explicitly set.
 */
export type LogLevel = 'info' | 'warn' | 'error';

export interface LogFields {
  [key: string]: unknown;
}

function isSilent(): boolean {
  if (process.env.LOG_LEVEL === 'silent') {
    return true;
  }
  return process.env.NODE_ENV === 'test' && process.env.LOG_LEVEL === undefined;
}

function emit(level: LogLevel, message: string, fields: LogFields): void {
  if (isSilent()) {
    return;
  }
  const entry: LogFields = {
    level,
    time: new Date().toISOString(),
    message,
    ...fields,
  };
  const line = JSON.stringify(entry);
  // eslint-disable-next-line no-console
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, fields: LogFields = {}): void => emit('info', message, fields),
  warn: (message: string, fields: LogFields = {}): void => emit('warn', message, fields),
  error: (message: string, fields: LogFields = {}): void => emit('error', message, fields),
};
