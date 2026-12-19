import Decimal from "decimal.js";
import { addCalendarDays } from "@/domain/time/timezone";
import { EDIT_WINDOW_CALENDAR_DAYS } from "./config";

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export interface MeasureRule {
  slug: string;
  pillarSlug: string;
  name: string;
  dailyTarget: string | number;
  weight: string | number;
  unit: string;
  isDuration: boolean;
}

export interface AttributionInput {
  measureSlug: string;
  amount: string | number;
}

export interface MeasureScoreResult {
  slug: string;
  pillarSlug: string;
  name: string;
  unit: string;
  dailyTarget: string;
  weight: string;
  rawActual: string;
  cappedRatio: string;
  uncappedRatio: string;
  overachieved: boolean;
  points: string;
}

export interface PillarScoreResult {
  slug: string;
  points: string;
  maxPoints: string;
}

export interface DailyScoreCalculation {
  totalScore: string;
  maxPossibleScore: string;
  measures: MeasureScoreResult[];
  pillars: PillarScoreResult[];
}

/**
 * Validates that a set of scoring measures sums to exactly 100.0000 weight points.
 * Time complexity: O(m). Space complexity: O(1).
 */
export function validateWeightsTotal100(measures: readonly MeasureRule[]): {
  valid: boolean;
  total: string;
} {
  let sum = new Decimal(0);
  for (const m of measures) {
    sum = sum.plus(new Decimal(m.weight));
  }
  return {
    valid: sum.eq(100),
    total: sum.toFixed(4),
  };
}

/**
 * Pure, deterministic daily score calculator using fixed-precision Decimal arithmetic.
 * Formula: measure_points = weight * min(aggregated_actual / daily_target, 1)
 * - Aggregates ALL attributions per measure BEFORE applying cap
 * - Retains raw overachievement in `rawActual` and `uncappedRatio`
 * - Zero negative points / punitive deductions
 *
 * Time complexity: O(n + m) where n = attribution count, m = 12 measures.
 * Space complexity: O(m).
 */
export function calculateDailyScore(
  rules: readonly MeasureRule[],
  attributions: readonly AttributionInput[],
): DailyScoreCalculation {
  const aggregated = new Map<string, Decimal>();

  for (const attr of attributions) {
    const val = new Decimal(attr.amount);
    if (val.lt(0)) {
      throw new Error(`Negative attribution forbidden for measure ${attr.measureSlug}`);
    }
    const prev = aggregated.get(attr.measureSlug) ?? new Decimal(0);
    aggregated.set(attr.measureSlug, prev.plus(val));
  }

  const measureResults: MeasureScoreResult[] = [];
  const pillarTotals = new Map<string, { pts: Decimal; max: Decimal }>();
  let grandTotal = new Decimal(0);
  let maxPossible = new Decimal(0);

  for (const rule of rules) {
    const target = new Decimal(rule.dailyTarget);
    const weight = new Decimal(rule.weight);
    if (target.lte(0)) throw new Error(`Measure ${rule.slug} target must be > 0`);
    if (weight.lt(0)) throw new Error(`Measure ${rule.slug} weight must be >= 0`);

    const rawActual = aggregated.get(rule.slug) ?? new Decimal(0);
    const uncappedRatio = rawActual.div(target);
    const cappedRatio = Decimal.min(uncappedRatio, new Decimal(1));
    const points = weight.times(cappedRatio);

    grandTotal = grandTotal.plus(points);
    maxPossible = maxPossible.plus(weight);

    const pEntry = pillarTotals.get(rule.pillarSlug) ?? {
      pts: new Decimal(0),
      max: new Decimal(0),
    };
    pEntry.pts = pEntry.pts.plus(points);
    pEntry.max = pEntry.max.plus(weight);
    pillarTotals.set(rule.pillarSlug, pEntry);

    measureResults.push({
      slug: rule.slug,
      pillarSlug: rule.pillarSlug,
      name: rule.name,
      unit: rule.unit,
      dailyTarget: target.toFixed(4),
      weight: weight.toFixed(4),
      rawActual: rawActual.toFixed(4),
      cappedRatio: cappedRatio.toFixed(6),
      uncappedRatio: uncappedRatio.toFixed(6),
      overachieved: uncappedRatio.gt(1),
      points: points.toFixed(4),
    });
  }

  const pillars: PillarScoreResult[] = [];
  for (const [slug, entry] of pillarTotals.entries()) {
    pillars.push({
      slug,
      points: entry.pts.toFixed(4),
      maxPoints: entry.max.toFixed(4),
    });
  }

  return {
    totalScore: grandTotal.toFixed(4),
    maxPossibleScore: maxPossible.toFixed(4),
    measures: measureResults,
    pillars,
  };
}

/**
 * Computes the last calendar date on which a daily record remains editable
 * under the 7-day editing window (DR-010).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function computeLockedAfterDate(localDateKey: string): string {
  return addCalendarDays(localDateKey, EDIT_WINDOW_CALENDAR_DAYS);
}

/**
 * Returns true if the record for `localDateKey` is permanently locked relative to `todayKey`.
 * Day 0..7 are editable (finalized edits require reason + create revision).
 * Day 8+ are strictly locked (correction notes only).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function isRecordLocked(localDateKey: string, todayKey: string): boolean {
  const lockedAfter = computeLockedAfterDate(localDateKey);
  return todayKey > lockedAfter;
}

/**
 * Computes calendar day count difference (b - a) safely without DST drift.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function calendarDaysBetween(aDateKey: string, bDateKey: string): number {
  const [ay, am, ad] = aDateKey.split("-").map(Number);
  const [by, bm, bd] = bDateKey.split("-").map(Number);
  const aUtc = Date.UTC(ay!, am! - 1, ad!);
  const bUtc = Date.UTC(by!, bm! - 1, bd!);
  return Math.round((bUtc - aUtc) / 86_400_000);
}
