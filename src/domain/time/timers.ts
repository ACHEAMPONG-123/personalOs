import {
  addCalendarDays,
  DEFAULT_TIMEZONE,
  getLocalDayUtcBounds,
  toLocalDateKey,
} from "@/domain/time/timezone";

export interface SplitTimeSegment {
  localDate: string;
  startUtc: Date;
  endUtc: Date;
  durationSeconds: number;
}

export interface TimeIntervalRef {
  id: string;
  startUtc: Date;
  endUtc: Date;
  measureSlug: string | null;
}

/**
 * Splits a running/completed UTC interval across 00:00..23:59 local calendar day boundaries
 * in the configured IANA timezone (Africa/Accra default, immune to Windows DST).
 * Exact to the second; sum of segment durations matches total elapsed seconds.
 * Time complexity: O(d) where d = number of calendar days crossed (typically 1 or 2).
 * Space complexity: O(d).
 */
export function splitIntervalAcrossLocalDays(
  startUtc: Date,
  endUtc: Date,
  timeZone: string = DEFAULT_TIMEZONE,
): SplitTimeSegment[] {
  if (endUtc.getTime() < startUtc.getTime()) {
    throw new Error("Timer endUtc cannot precede startUtc.");
  }

  const segments: SplitTimeSegment[] = [];
  let cursorMs = startUtc.getTime();
  const endMs = endUtc.getTime();

  while (cursorMs < endMs) {
    const cursorDate = new Date(cursorMs);
    const localDate = toLocalDateKey(cursorDate, timeZone);
    const { nextDayStartUtc } = getLocalDayUtcBounds(localDate, timeZone);
    const segmentEndMs = Math.min(endMs, nextDayStartUtc.getTime());
    const durationSeconds = Math.max(0, Math.round((segmentEndMs - cursorMs) / 1000));

    segments.push({
      localDate,
      startUtc: new Date(cursorMs),
      endUtc: new Date(segmentEndMs),
      durationSeconds,
    });

    if (segmentEndMs <= cursorMs) {
      // Defensive guard against unexpected timezone jump loops
      const nextDay = addCalendarDays(localDate, 1);
      cursorMs = getLocalDayUtcBounds(nextDay, timeZone).startUtc.getTime();
    } else {
      cursorMs = segmentEndMs;
    }
  }

  // Handle zero-duration instantaneous stop cleanly
  if (segments.length === 0) {
    const localDate = toLocalDateKey(startUtc, timeZone);
    segments.push({
      localDate,
      startUtc: new Date(startUtc.getTime()),
      endUtc: new Date(endUtc.getTime()),
      durationSeconds: 0,
    });
  }

  return segments;
}

/**
 * Detects overlapping elapsed intervals using sort + linear sweep.
 * Enforces REQ-014: the same elapsed minutes cannot be credited twice
 * to overlapping duration measures.
 * Time complexity: O(k log k) where k = intervals on the date.
 * Space complexity: O(k).
 */
export function findOverlappingDurationIntervals(
  intervals: readonly TimeIntervalRef[],
): Array<{ firstId: string; secondId: string; overlapSeconds: number }> {
  const sorted = [...intervals].sort(
    (a, b) => a.startUtc.getTime() - b.startUtc.getTime(),
  );
  const overlaps: Array<{ firstId: string; secondId: string; overlapSeconds: number }> = [];

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const nxt = sorted[j]!;
      if (nxt.startUtc.getTime() >= cur.endUtc.getTime()) break;
      const overlapMs = Math.min(cur.endUtc.getTime(), nxt.endUtc.getTime()) - nxt.startUtc.getTime();
      if (overlapMs > 0) {
        overlaps.push({
          firstId: cur.id,
          secondId: nxt.id,
          overlapSeconds: Math.round(overlapMs / 1000),
        });
      }
    }
  }

  return overlaps;
}
