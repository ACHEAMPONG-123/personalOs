import { describe, expect, it } from "vitest";
import {
  computeDerivedProgressPercent,
  deriveGoalPeriod,
  getContinuousCalendarWeek,
  getIsoWeekMonday,
  validateGoalHierarchy,
  validatePrincipalPriorityLimit,
  validateTaskPlacement,
} from "@/domain/goals/hierarchy";
import {
  DEFAULT_CONSTITUTION_V1,
  DEFAULT_LIFE_DOMAINS,
  validateConstitutionAmendment,
} from "@/domain/constitution/defaults";

describe("goals hierarchy & DR-002 Option C month boundary domain", () => {
  it("computes ISO Monday correctly for Monday, Wednesday, and Sunday", () => {
    expect(getIsoWeekMonday("2026-11-30")).toBe("2026-11-30");
    expect(getIsoWeekMonday("2026-12-02")).toBe("2026-11-30");
    expect(getIsoWeekMonday("2026-12-06")).toBe("2026-11-30");
  });

  it("splits cross-month and cross-year calendar weeks into strict month slices", () => {
    const crossMonth = getContinuousCalendarWeek("2026-12-02");
    expect(crossMonth.monday).toBe("2026-11-30");
    expect(crossMonth.sunday).toBe("2026-12-06");
    expect(crossMonth.crossesMonthBoundary).toBe(true);
    expect(crossMonth.slices).toEqual([
      { monthKey: "2026-11", startDate: "2026-11-30", endDate: "2026-11-30", dates: ["2026-11-30"] },
      {
        monthKey: "2026-12",
        startDate: "2026-12-01",
        endDate: "2026-12-06",
        dates: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"],
      },
    ]);

    const crossYear = getContinuousCalendarWeek("2026-12-30");
    expect(crossYear.monday).toBe("2026-12-28");
    expect(crossYear.sunday).toBe("2027-01-03");
    expect(crossYear.slices.map((s) => s.monthKey)).toEqual(["2026-12", "2027-01"]);
  });

  it("derives valid period bounds and rejects non-Monday or non-overlapping week keys", () => {
    expect(deriveGoalPeriod("year", "2026")).toEqual({
      monthKey: null,
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
    });
    expect(deriveGoalPeriod("quarter", "2026-Q4")).toEqual({
      monthKey: null,
      periodStart: "2026-10-01",
      periodEnd: "2026-12-31",
    });
    expect(deriveGoalPeriod("month", "2026-02")).toEqual({
      monthKey: "2026-02",
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
    });
    expect(deriveGoalPeriod("week", "2026-12:2026-11-30")).toEqual({
      monthKey: "2026-12",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-06",
    });
    expect("error" in deriveGoalPeriod("week", "2026-12:2026-12-02")).toBe(true);
    expect("error" in deriveGoalPeriod("week", "2026-10:2026-11-30")).toBe(true);
  });

  it("rejects cross-month goal links, wrong parent levels, and orphan weekly goals", () => {
    const novMonth = {
      id: "m-nov",
      level: "month" as const,
      periodKey: "2026-11",
      monthKey: "2026-11",
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      status: "active" as const,
    };
    const decWeek = {
      level: "week" as const,
      periodKey: "2026-12:2026-11-30",
      monthKey: "2026-12",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-06",
      parentGoalId: "m-nov",
    };
    expect(validateGoalHierarchy(decWeek, novMonth).valid).toBe(false);
    expect(validateGoalHierarchy({ ...decWeek, parentGoalId: null }, null).code).toBe("PARENT_REQUIRED");
  });

  it("enforces same-month task placement and 3-principal-priority limit", () => {
    const decSlice = {
      id: "w-dec",
      level: "week" as const,
      periodKey: "2026-12:2026-11-30",
      monthKey: "2026-12",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-06",
      status: "active" as const,
    };
    expect(validateTaskPlacement("2026-12-03", decSlice).valid).toBe(true);
    expect(validateTaskPlacement("2026-11-30", decSlice).code).toBe("CROSS_MONTH_TASK_FORBIDDEN");
    expect(validateTaskPlacement("2026-12-07", decSlice).code).toBe("TASK_DATE_OUTSIDE_WEEK");

    expect(validatePrincipalPriorityLimit("week", true, "active", 2).valid).toBe(true);
    expect(validatePrincipalPriorityLimit("week", true, "active", 3).code).toBe("PRIORITY_LIMIT_EXCEEDED");
    expect(validatePrincipalPriorityLimit("month", true, "active", 0).code).toBe("PRIORITY_LEVEL_INVALID");
  });

  it("computes derived progress strictly with Decimal precision", () => {
    const ms = computeDerivedProgressPercent({
      milestones: [
        { weight: 1, isCompleted: true },
        { weight: 2, isCompleted: false },
      ],
      childProgressPercents: [100],
    });
    expect(ms).toEqual({ percent: 33.33, source: "milestones" });

    const children = computeDerivedProgressPercent({
      milestones: [],
      childProgressPercents: [50, 100],
    });
    expect(children).toEqual({ percent: 75, source: "children" });

    const taskRollup = computeDerivedProgressPercent({
      milestones: [],
      childProgressPercents: [],
      completedTasksCount: 3,
      totalTasksCount: 4,
    });
    expect(taskRollup).toEqual({ percent: 75, source: "tasks" });
  });

  it("validates constitution defaults (2 principles, 7 laws, 10 domains) and formal amendments", () => {
    expect(DEFAULT_CONSTITUTION_V1.governingPrinciples).toHaveLength(2);
    expect(DEFAULT_CONSTITUTION_V1.personalLaws).toHaveLength(7);
    expect(DEFAULT_LIFE_DOMAINS).toHaveLength(10);

    expect(
      validateConstitutionAmendment({
        reviewCycle: "initial",
        amendmentReason: "Quick frustrating change",
        evidenceNote: "None today",
        expectedBenefit: "Feels easier",
        risksNote: "Slippage risk",
        effectiveDate: "2026-12-19",
      }).valid,
    ).toBe(false);

    expect(
      validateConstitutionAmendment({
        reviewCycle: "monthly",
        amendmentReason: "Observed recurring conflict with exam schedule.",
        evidenceNote: "Four weeks of review logs.",
        expectedBenefit: "Higher completion honesty.",
        risksNote: "May require tighter planning.",
        effectiveDate: "2027-01-01",
      }).valid,
    ).toBe(true);
  });
});
