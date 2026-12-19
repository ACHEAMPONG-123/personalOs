import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const DEFAULT_TIMEZONE = "Africa/Accra";

/**
 * Validates that a string is a valid IANA time zone identifier.
 * Time complexity: O(1) — single Intl lookup.
 * Space complexity: O(1).
 */
export function isValidTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the YYYY-MM-DD calendar day key for a UTC instant in the given IANA timezone.
 * Never depends on the host OS timezone (e.g., Windows GMT Standard Time with DST).
 * Time complexity: O(1).
 * Space complexity: O(1).
 */
export function toLocalDateKey(utcDate: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(utcDate, timeZone, "yyyy-MM-dd");
}

/**
 * Returns the exact UTC inclusive start (00:00:00.000) and exclusive next-day start
 * for a given local calendar date in the specified IANA timezone.
 * Using [startUtc, nextDayStartUtc) avoids 23:59:59.999 rounding bugs.
 * Time complexity: O(1).
 * Space complexity: O(1).
 */
export function getLocalDayUtcBounds(
  localDateKey: string,
  timeZone: string = DEFAULT_TIMEZONE,
): { startUtc: Date; nextDayStartUtc: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDateKey)) {
    throw new Error(`Invalid localDateKey format: ${localDateKey}`);
  }
  const startUtc = fromZonedTime(`${localDateKey} 00:00:00.000`, timeZone);
  const nextDateKey = addCalendarDays(localDateKey, 1);
  const nextDayStartUtc = fromZonedTime(`${nextDateKey} 00:00:00.000`, timeZone);
  return { startUtc, nextDayStartUtc };
}

/**
 * Adds whole calendar days to a YYYY-MM-DD key purely in Gregorian calendar arithmetic.
 * Immune to DST shifts.
 * Time complexity: O(1).
 * Space complexity: O(1).
 */
export function addCalendarDays(localDateKey: string, days: number): string {
  const parts = localDateKey.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`Invalid localDateKey: ${localDateKey}`);
  }
  const utcMidnight = Date.UTC(year, month - 1, day + days);
  const d = new Date(utcMidnight);
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

/**
 * Formats a UTC instant for display in the configured IANA timezone.
 * Time complexity: O(1).
 * Space complexity: O(1).
 */
export function formatLocalDateTime(
  utcDate: Date,
  timeZone: string = DEFAULT_TIMEZONE,
  pattern: string = "yyyy-MM-dd HH:mm",
): string {
  return formatInTimeZone(utcDate, timeZone, pattern);
}
