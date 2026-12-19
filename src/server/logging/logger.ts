import fs from "node:fs";
import path from "node:path";

type LogLevel = "debug" | "info" | "warn" | "error";

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "password_hash",
  "token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "sessiontoken",
  "session_token",
  "authorization",
  "cookie",
  "set-cookie",
  "prayer",
  "prayertext",
  "prayer_text",
  "journal",
  "journaltext",
  "journal_text",
  "reflection",
  "secret",
  "clientsecret",
  "client_secret",
]);

/**
 * Recursively redacts sensitive keys from structured log metadata.
 * Prevents accidental logging of passwords, OAuth tokens, cookies, prayer or journal text.
 * Time complexity: O(k) where k = total nodes in metadata object.
 * Space complexity: O(k) for the cloned sanitized tree.
 */
export function sanitizeLogMeta(value: unknown, depth: number = 0): unknown {
  if (depth > 5) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogMeta(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeLogMeta(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

function writeLogLine(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? { meta: sanitizeLogMeta(meta) } : {}),
  };
  const line = JSON.stringify(entry);

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    process.stdout.write(`${line}\n`);
  }

  const storageRoot = process.env.STORAGE_ROOT;
  if (storageRoot && process.env.NODE_ENV !== "test") {
    try {
      const logDir = path.join(storageRoot, "logs");
      if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
      const datePart = entry.ts.slice(0, 10);
      fs.appendFileSync(path.join(logDir, `app-${datePart}.jsonl`), `${line}\n`, "utf8");
    } catch {
      // Avoid recursive logging failures if disk is temporarily full
    }
  }
}

export const logger = {
  debug: (event: string, meta?: Record<string, unknown>) => writeLogLine("debug", event, meta),
  info: (event: string, meta?: Record<string, unknown>) => writeLogLine("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => writeLogLine("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => writeLogLine("error", event, meta),
};
