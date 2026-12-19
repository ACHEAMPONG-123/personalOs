import { describe, expect, it } from "vitest";
import {
  computeNextRetryDelayMs,
  detectClockDrift,
  hasVersionConflict,
} from "@/domain/sync/queue";
import {
  checkBibleBookCompletion,
  distributeBibleBookAcrossSevenDays,
} from "@/domain/bible/distributor";
import {
  calculateCreditWeightedGpa,
  projectCourseTarget,
  validateAssessmentWeights,
} from "@/domain/academics/gpa";
import { convertToUsdImmutable, summarizeFinancesUsd } from "@/domain/finance/ledger";
import {
  canMarkBookCompleted,
  DAILY_GENERAL_READING_PAGES_TARGET,
} from "@/domain/reading/rules";
import {
  buildPlainTextSnippet,
  hasPdfMagicBytes,
  pageNeedsOcr,
} from "@/domain/pdf/classifier";
import {
  buildDeterministicIcalUid,
  classifyCalendarConflict,
} from "@/domain/calendar/sync-rules";

describe("Phase 4 offline sync domain rules", () => {
  it("computes bounded exponential backoff, clock drift, and version conflicts", () => {
    expect(computeNextRetryDelayMs(1)).toBe(2000);
    expect(computeNextRetryDelayMs(10)).toBe(900_000);
    expect(detectClockDrift("2026-12-19T12:00:00.000Z", Date.parse("2026-12-19T12:06:00.000Z"))).toEqual({
      drifted: true,
      offsetMinutes: 6,
    });
    expect(hasVersionConflict("create", null, 1)).toBe(false);
    expect(hasVersionConflict("update", 1, 2)).toBe(true);
    expect(hasVersionConflict("update", 2, 2)).toBe(false);
  });
});

describe("Phase 5 personal modules domain rules", () => {
  it("distributes 1-chapter and 150-chapter Bible books across 7 days cleanly", () => {
    const jude = distributeBibleBookAcrossSevenDays(1);
    expect(jude.reduce((s, d) => s + d.chapterCount, 0)).toBe(1);
    expect(jude[0]!.chapterCount).toBe(1);
    expect(jude[1]!.chapterCount).toBe(0);

    const psalms = distributeBibleBookAcrossSevenDays(150);
    expect(psalms.reduce((s, d) => s + d.chapterCount, 0)).toBe(150);
    expect(psalms[0]!.startChapter).toBe(1);
    expect(psalms[6]!.endChapter).toBe(150);

    expect(
      checkBibleBookCompletion(2, [
        { chapterNumber: 1, practicalApplication: "Pray daily" },
        { chapterNumber: 2, practicalApplication: "Serve neighbour" },
      ]).complete,
    ).toBe(true);
  });

  it("enforces 30-page reading target and book completion standard", () => {
    expect(DAILY_GENERAL_READING_PAGES_TARGET).toBe(30);
    const blocked = canMarkBookCompleted({
      format: "physical",
      totalPages: 200,
      pagesCompleted: 150,
      totalAudioMinutes: null,
      audioMinutesCompleted: 0,
      centralIdeaReflection: "Short",
      finalSummary: "Too short",
      lessonsCount: 0,
      ratingsComplete: false,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.missing.length).toBeGreaterThanOrEqual(4);
  });

  it("computes GPA only when grading scale is configured and flags infeasible projections", () => {
    const emptyScale = calculateCreditWeightedGpa(
      [{ courseCode: "ICT101", creditHours: 3, assessments: [{ weightPercent: 100, maxScore: 100, earnedScore: 85 }] }],
      [],
    );
    expect(emptyScale.scaleConfigured).toBe(false);
    expect(emptyScale.gpa).toBeNull();

    expect(
      validateAssessmentWeights([
        { weightPercent: 40, maxScore: 100, earnedScore: 30 },
        { weightPercent: 60, maxScore: 100, earnedScore: null },
      ]).isComplete,
    ).toBe(true);

    const infeasible = projectCourseTarget(
      [
        { weightPercent: 70, maxScore: 100, earnedScore: 20 },
        { weightPercent: 30, maxScore: 100, earnedScore: null },
      ],
      80,
    );
    expect(infeasible.feasible).toBe(false);
    expect(infeasible.requiredRemainingAveragePercent).toBeGreaterThan(100);
  });

  it("handles immutable GHS/USD FX conversion and separated business/personal summary", () => {
    expect(convertToUsdImmutable(1000, "GHS", 0.065)).toBe("65.00");
    expect(convertToUsdImmutable(250, "USD", 15)).toBe("250.00");

    const sum = summarizeFinancesUsd([
      { entryType: "revenue", scope: "business", amountUsd: "400.00" },
      { entryType: "expense", scope: "business", amountUsd: "100.00" },
      { entryType: "personal_income", scope: "personal", amountUsd: "150.00" },
    ]);
    expect(sum.grossRevenueUsd).toBe("400.00");
    expect(sum.netBusinessProfitUsd).toBe("300.00");
    expect(sum.personalIncomeUsd).toBe("150.00");
    expect(sum.targetProgressPercent).toBe(50);
  });
});

describe("Phase 6 PDF & Calendar domain rules", () => {
  it("validates PDF magic bytes, scanned-page heuristic, and plain-text snippets", () => {
    expect(hasPdfMagicBytes(Buffer.from("%PDF-1.7\n..."))).toBe(true);
    expect(hasPdfMagicBytes(Buffer.from("MZ-fake-exe"))).toBe(false);
    expect(pageNeedsOcr("   ")).toBe(true);
    expect(pageNeedsOcr("A".repeat(60) + " selectable text")).toBe(false);
    expect(buildPlainTextSnippet("Hello world from Personal OS database guide.", "database")).toContain("database");
  });

  it("generates deterministic iCalUID and protects external busy events from overwrite", () => {
    expect(buildDeterministicIcalUid("ABC-123")).toBe("personal-os-abc-123@personal-os.local");
    expect(
      classifyCalendarConflict({
        ownership: "external_busy",
        localSyncState: "synced",
        storedRemoteEtag: "e1",
        incomingRemoteEtag: "e2",
      }),
    ).toBe("external_readonly_update");
    expect(
      classifyCalendarConflict({
        ownership: "personal_os",
        localSyncState: "pending",
        storedRemoteEtag: "e1",
        incomingRemoteEtag: "e2",
      }),
    ).toBe("conflict");
  });
});
