import Decimal from "decimal.js";
import { addCalendarDays } from "@/domain/time/timezone";

export type DayAnalyticsState = "open" | "finalized" | "unrecorded";

export interface DailyAnalyticsPoint {
  localDate: string;
  dayState: DayAnalyticsState;
  totalScore: number | null; // null strictly for 'unrecorded'
}

export interface HeatmapCell {
  localDate: string;
  dayState: DayAnalyticsState;
  score: number | null;
  bucket: "unrecorded" | "zero" | "low" | "mid" | "high";
}

/**
 * Builds an N-day calendar heatmap strictly distinguishing `unrecorded` (missing data)
 * from `finalized 0.00` (zero qualifying activity).
 * Time complexity: O(N + R) where N = window days, R = DB records.
 * Space complexity: O(N).
 */
export function buildHeatmapSeries(
  endDateKey: string,
  windowDays: number,
  records: ReadonlyArray<{ localDate: string; dayState: DayAnalyticsState; totalScore: number | null }>,
): HeatmapCell[] {
  const byDate = new Map(records.map((r) => [r.localDate, r]));
  const startDateKey = addCalendarDays(endDateKey, -(windowDays - 1));
  const cells: HeatmapCell[] = [];

  for (let i = 0; i < windowDays; i++) {
    const dateKey = addCalendarDays(startDateKey, i);
    const rec = byDate.get(dateKey);
    if (!rec || rec.dayState === "unrecorded") {
      cells.push({ localDate: dateKey, dayState: "unrecorded", score: null, bucket: "unrecorded" });
      continue;
    }
    const score = rec.totalScore ?? 0;
    let bucket: HeatmapCell["bucket"] = "zero";
    if (score >= 80) bucket = "high";
    else if (score >= 50) bucket = "mid";
    else if (score > 0) bucket = "low";
    cells.push({ localDate: dateKey, dayState: rec.dayState, score, bucket });
  }

  return cells;
}

/**
 * Computes moving average over recorded/finalized days ONLY (never treating unrecorded as 0).
 * Time complexity: O(N). Space complexity: O(1).
 */
export function computeRecordedMovingAverage(
  cells: readonly HeatmapCell[],
  lastNDays: number,
): number | null {
  const slice = cells.slice(-lastNDays).filter((c) => c.dayState === "finalized" && c.score !== null);
  if (slice.length === 0) return null;
  let sum = new Decimal(0);
  for (const c of slice) {
    sum = sum.plus(c.score!);
  }
  return sum.div(slice.length).toDecimalPlaces(2).toNumber();
}

/**
 * Computes current and best consecutive streaks of finalized days meeting `minScore`.
 * Unrecorded days break streaks (no hidden rest-day bridging).
 * Time complexity: O(N). Space complexity: O(1).
 */
export function computeQualifyingStreaks(
  cells: readonly HeatmapCell[],
  minScore: number = 50,
): { currentStreak: number; bestStreak: number } {
  let best = 0;
  let run = 0;
  for (const c of cells) {
    if (c.dayState === "finalized" && (c.score ?? 0) >= minScore) {
      run++;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  // Current streak walks backwards from most recent finalized day (ignoring today if still 'open')
  let current = 0;
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i]!;
    if (i === cells.length - 1 && c.dayState === "open") continue;
    if (c.dayState === "finalized" && (c.score ?? 0) >= minScore) {
      current++;
    } else {
      break;
    }
  }
  return { currentStreak: current, bestStreak: best };
}
