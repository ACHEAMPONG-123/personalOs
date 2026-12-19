import { describe, expect, it } from "vitest";
import { computeXpProgress, rankForLevel, xpRequiredForLevel } from "@/domain/xp/ranks";
import {
  buildHeatmapSeries,
  computeQualifyingStreaks,
  computeRecordedMovingAverage,
} from "@/domain/analytics/metrics";

describe("Phase 7 XP, Ranks & Analytics domain rules", () => {
  it("computes exact XP_level_L = 50 * L * (L - 1) and rank ladder", () => {
    expect(xpRequiredForLevel(1)).toBe(0);
    expect(xpRequiredForLevel(2)).toBe(100);
    expect(xpRequiredForLevel(3)).toBe(300);
    expect(xpRequiredForLevel(4)).toBe(600);
    expect(xpRequiredForLevel(15)).toBe(10500);

    expect(rankForLevel(1)).toBe("Starter");
    expect(rankForLevel(3)).toBe("Builder");
    expect(rankForLevel(6)).toBe("Operator");
    expect(rankForLevel(10)).toBe("Architect");
    expect(rankForLevel(15)).toBe("Master");

    const prog = computeXpProgress(350);
    expect(prog.level).toBe(3);
    expect(prog.rank).toBe("Builder");
    expect(prog.currentLevelFloorXp).toBe(300);
    expect(prog.nextLevelXp).toBe(600);
  });

  it("distinguishes unrecorded days from finalized zero-score days in heatmap, moving avg, and streaks", () => {
    const cells = buildHeatmapSeries("2026-12-19", 5, [
      { localDate: "2026-12-15", dayState: "finalized", totalScore: 70 },
      { localDate: "2026-12-16", dayState: "finalized", totalScore: 80 },
      // 2026-12-17 missing -> unrecorded
      { localDate: "2026-12-18", dayState: "finalized", totalScore: 0 },
      { localDate: "2026-12-19", dayState: "open", totalScore: 40 },
    ]);

    expect(cells[2]!.dayState).toBe("unrecorded");
    expect(cells[2]!.score).toBeNull();
    expect(cells[2]!.bucket).toBe("unrecorded");

    expect(cells[3]!.dayState).toBe("finalized");
    expect(cells[3]!.score).toBe(0);
    expect(cells[3]!.bucket).toBe("zero");

    // Moving average across finalized days ONLY: (70 + 80 + 0) / 3 = 50.00
    expect(computeRecordedMovingAverage(cells, 5)).toBe(50);

    // Unrecorded day on Dec 17 breaks streak; best streak is 2 (Dec 15-16)
    expect(computeQualifyingStreaks(cells, 50)).toEqual({ currentStreak: 0, bestStreak: 2 });
  });
});
