type LogLevel = "debug" | "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

function formatValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function write(level: LogLevel, message: string, context: LogContext = {}): void {
  const timestamp = new Date().toISOString();
  const levelLabel = level.toUpperCase().padEnd(5);
  const contextText = Object.entries(context)
    .map(([key, value]) => `${key}=${formatValue(value)}`)
    .join("  |  ");
  const line = `[${timestamp}] [${levelLabel}] ${message}${contextText ? `  |  ${contextText}` : ""}`;

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, context?: LogContext) => write("debug", message, context),
  info: (message: string, context?: LogContext) => write("info", message, context),
  warn: (message: string, context?: LogContext) => write("warn", message, context),
  error: (message: string, context?: LogContext) => write("error", message, context),
};
