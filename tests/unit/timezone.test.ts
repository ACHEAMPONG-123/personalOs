import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  DEFAULT_TIMEZONE,
  getLocalDayUtcBounds,
  isValidTimeZone,
  toLocalDateKey,
} from "@/domain/time/timezone";

describe("timezone domain (Africa/Accra DST independence)", () => {
  it("validates IANA timezones accurately", () => {
    expect(isValidTimeZone("Africa/Accra")).toBe(true);
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("Not/A_Zone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  it("keeps Africa/Accra at UTC+00:00 even during UK summer BST DST", () => {
    // 2026-07-15 23:30:00 UTC is 2026-07-16 00:30 in Europe/London (BST),
    // but MUST still be 2026-07-15 in Africa/Accra!
    const julyLateUtc = new Date("2026-07-15T23:30:00.000Z");
    expect(toLocalDateKey(julyLateUtc, DEFAULT_TIMEZONE)).toBe("2026-07-15");
    expect(toLocalDateKey(julyLateUtc, "Europe/London")).toBe("2026-07-16");
  });

  it("computes exact 24h UTC day bounds for Africa/Accra across DST change dates", () => {
    const marchBounds = getLocalDayUtcBounds("2026-03-29", DEFAULT_TIMEZONE);
    expect(marchBounds.startUtc.toISOString()).toBe("2026-03-29T00:00:00.000Z");
    expect(marchBounds.nextDayStartUtc.toISOString()).toBe("2026-03-30T00:00:00.000Z");
    expect(marchBounds.nextDayStartUtc.getTime() - marchBounds.startUtc.getTime()).toBe(86_400_000);

    const octBounds = getLocalDayUtcBounds("2026-10-25", DEFAULT_TIMEZONE);
    expect(octBounds.nextDayStartUtc.getTime() - octBounds.startUtc.getTime()).toBe(86_400_000);
  });

  it("adds calendar days safely across month and leap-year boundaries", () => {
    expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addCalendarDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addCalendarDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addCalendarDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
