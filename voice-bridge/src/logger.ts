export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function getLevel(): LogLevel {
  return (process.env.LOG_LEVEL as LogLevel) || "info";
}

function shouldLog(level: LogLevel): boolean {
  return LEVELS[level] >= LEVELS[getLevel()];
}

function timestamp(): string {
  return new Date().toISOString();
}

function formatMeta(meta?: Record<string, unknown>): string {
  if (!meta || Object.keys(meta).length === 0) return "";
  return ` ${JSON.stringify(meta)}`;
}

export const logger = {
  debug(msg: string, meta?: Record<string, unknown>) {
    if (shouldLog("debug")) {
      console.debug(`[${timestamp()}] [DEBUG] ${msg}${formatMeta(meta)}`);
    }
  },
  info(msg: string, meta?: Record<string, unknown>) {
    if (shouldLog("info")) {
      console.info(`[${timestamp()}] [INFO] ${msg}${formatMeta(meta)}`);
    }
  },
  warn(msg: string, meta?: Record<string, unknown>) {
    if (shouldLog("warn")) {
      console.warn(`[${timestamp()}] [WARN] ${msg}${formatMeta(meta)}`);
    }
  },
  error(msg: string, meta?: Record<string, unknown>) {
    if (shouldLog("error")) {
      console.error(`[${timestamp()}] [ERROR] ${msg}${formatMeta(meta)}`);
    }
  },
};
