import { describe, expect, it } from "vitest";
import fc from "fast-check";
import Decimal from "decimal.js";
import {
  DEFAULT_MEASURES_V1,
  DEFAULT_PILLARS_V1,
  SEVEN_SCHEDULED_BLOCKS,
} from "@/domain/scoring/config";
import {
  calculateDailyScore,
  isRecordLocked,
  validateWeightsTotal100,
} from "@/domain/scoring/engine";
import {
  findOverlappingDurationIntervals,
  splitIntervalAcrossLocalDays,
} from "@/domain/time/timers";

describe("scoring engine v1.1 (6 pillars, 12 measures, 30-page reading target)", () => {
  it("preserves exact weights totaling 100, Spiritual=15, Reading=30 pages, 8 units=720m", () => {
    expect(DEFAULT_PILLARS_V1).toHaveLength(6);
    expect(DEFAULT_MEASURES_V1).toHaveLength(12);
    expect(validateWeightsTotal100(DEFAULT_MEASURES_V1)).toEqual({
      valid: true,
      total: "100.0000",
    });

    const reading = DEFAULT_MEASURES_V1.find((m) => m.slug === "pages_read")!;
    expect(reading.dailyTarget).toBe("30.0000");
    expect(reading.weight).toBe("20.0000");

    const spiritualSum = DEFAULT_PILLARS_V1.find((p) => p.slug === "spiritual_development")!;
    expect(spiritualSum.weight).toBe("15.0000");

    const totalUnits = SEVEN_SCHEDULED_BLOCKS.reduce((s, b) => s + b.focusUnits, 0);
    const totalMins = SEVEN_SCHEDULED_BLOCKS.reduce((s, b) => s + b.plannedMinutes, 0);
    expect(totalUnits).toBe(8);
    expect(totalMins).toBe(720);
  });

  it("scores 30 pages as full 20 pts, 20 pages proportionally, 45 pages capped w/ overachievement retained", () => {
    const full = calculateDailyScore(DEFAULT_MEASURES_V1, [{ measureSlug: "pages_read", amount: 30 }]);
    expect(full.totalScore).toBe("20.0000");

    const oldTwenty = calculateDailyScore(DEFAULT_MEASURES_V1, [{ measureSlug: "pages_read", amount: 20 }]);
    expect(oldTwenty.totalScore).toBe("13.3333");

    const half = calculateDailyScore(DEFAULT_MEASURES_V1, [{ measureSlug: "pages_read", amount: 15 }]);
    expect(half.totalScore).toBe("10.0000");

    const over = calculateDailyScore(DEFAULT_MEASURES_V1, [
      { measureSlug: "pages_read", amount: 25 },
      { measureSlug: "pages_read", amount: 20 },
    ]);
    const readingRes = over.measures.find((m) => m.slug === "pages_read")!;
    expect(readingRes.rawActual).toBe("45.0000");
    expect(readingRes.overachieved).toBe(true);
    expect(readingRes.points).toBe("20.0000");
    expect(over.totalScore).toBe("20.0000");
  });

  it("matches exact updated 30-page regression vector", () => {
    // Regression fixture:
    //   coding_time: 180/180 (6) + features_built: 1/1 (6) + bugs_debugged: 1/1 (6)
    //   pages_read: 30/30 (20)
    //   content_shipped: 1/1 (10)
    //   bible_chapters: 3/3 (7.5) + prayer_time: 15/30 (3.75)
    //   workout_time: 30/30 (5)
    //   Total = 6 + 6 + 6 + 20 + 10 + 7.5 + 3.75 + 5 = 64.2500
    const res = calculateDailyScore(DEFAULT_MEASURES_V1, [
      { measureSlug: "coding_time", amount: 180 },
      { measureSlug: "features_built", amount: 1 },
      { measureSlug: "bugs_debugged", amount: 1 },
      { measureSlug: "pages_read", amount: 30 },
      { measureSlug: "content_shipped", amount: 1 },
      { measureSlug: "bible_chapters", amount: 3 },
      { measureSlug: "prayer_time", amount: 15 },
      { measureSlug: "workout_time", amount: 30 },
    ]);
    expect(res.totalScore).toBe("64.2500");
  });

  it("rejects negative attributions", () => {
    expect(() =>
      calculateDailyScore(DEFAULT_MEASURES_V1, [{ measureSlug: "pages_read", amount: -5 }]),
    ).toThrow(/Negative/);
  });

  it("satisfies [0, 100] bounds and monotonicity under property-based testing", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 500 }), { minLength: 12, maxLength: 12 }),
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 1, max: 50 }),
        (amounts, boostIdx, boost) => {
          const baseAttrs = DEFAULT_MEASURES_V1.map((m, i) => ({
            measureSlug: m.slug,
            amount: amounts[i]!,
          }));
          const boostedAttrs = baseAttrs.map((a, i) =>
            i === boostIdx ? { ...a, amount: a.amount + boost } : a,
          );
          const s1 = new Decimal(calculateDailyScore(DEFAULT_MEASURES_V1, baseAttrs).totalScore);
          const s2 = new Decimal(calculateDailyScore(DEFAULT_MEASURES_V1, boostedAttrs).totalScore);
          expect(s1.gte(0) && s1.lte(100)).toBe(true);
          expect(s2.gte(s1)).toBe(true);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("enforces exact 7-day editing window lock boundary", () => {
    expect(isRecordLocked("2026-12-12", "2026-12-19")).toBe(false); // Day 7: editable
    expect(isRecordLocked("2026-12-11", "2026-12-19")).toBe(true);  // Day 8: LOCKED
    expect(isRecordLocked("2026-12-19", "2026-12-19")).toBe(false); // Today: editable
  });
});

describe("timer midnight splitting & overlap detection", () => {
  it("splits interval crossing midnight in Africa/Accra even during UK DST", () => {
    const startUtc = new Date("2026-07-15T23:40:00.000Z");
    const endUtc = new Date("2026-07-16T00:25:00.000Z");
    const segs = splitIntervalAcrossLocalDays(startUtc, endUtc, "Africa/Accra");
    expect(segs).toHaveLength(2);
    expect(segs[0]!.localDate).toBe("2026-07-15");
    expect(segs[0]!.durationSeconds).toBe(1200); // 20 min
    expect(segs[1]!.localDate).toBe("2026-07-16");
    expect(segs[1]!.durationSeconds).toBe(1500); // 25 min
  });

  it("detects overlapping duration intervals while allowing contiguous back-to-back sessions", () => {
    const a = {
      id: "a",
      startUtc: new Date("2026-12-19T08:00:00.000Z"),
      endUtc: new Date("2026-12-19T09:30:00.000Z"),
      measureSlug: "coding_time",
    };
    const bTouch = {
      id: "b",
      startUtc: new Date("2026-12-19T09:30:00.000Z"),
      endUtc: new Date("2026-12-19T11:00:00.000Z"),
      measureSlug: "engagement_time",
    };
    const cOverlap = {
      id: "c",
      startUtc: new Date("2026-12-19T09:00:00.000Z"),
      endUtc: new Date("2026-12-19T10:00:00.000Z"),
      measureSlug: "workout_time",
    };
    expect(findOverlappingDurationIntervals([a, bTouch])).toHaveLength(0);
    const hits = findOverlappingDurationIntervals([a, cOverlap]);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.overlapSeconds).toBe(1800);
  });
});
