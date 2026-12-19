import Decimal from "decimal.js";
import { addCalendarDays } from "@/domain/time/timezone";

export type GoalLevel = "year" | "quarter" | "month" | "week" | "day";
export type GoalType = "effort" | "outcome";
export type GoalStatus = "active" | "paused" | "completed" | "cancelled" | "archived";

export const GOAL_LEVELS: readonly GoalLevel[] = ["year", "quarter", "month", "week", "day"];
export const MAX_PRINCIPAL_PRIORITIES = 3;

const PARENT_LEVEL_MAP: Record<GoalLevel, GoalLevel | null> = {
  year: null,
  quarter: "year",
  month: "quarter",
  week: "month",
  day: "week",
};

export interface CalendarWeekSlice {
  monthKey: string;
  startDate: string;
  endDate: string;
  dates: string[];
}

export interface ContinuousCalendarWeek {
  monday: string;
  sunday: string;
  allDates: string[];
  crossesMonthBoundary: boolean;
  slices: CalendarWeekSlice[];
}

export interface GoalHierarchyCandidate {
  level: GoalLevel;
  periodKey: string;
  monthKey: string | null;
  periodStart: string;
  periodEnd: string;
  parentGoalId: string | null;
}

export interface ParentGoalSummary {
  id: string;
  level: GoalLevel;
  periodKey: string;
  monthKey: string | null;
  periodStart: string;
  periodEnd: string;
  status: GoalStatus;
}

export interface ValidationResult {
  valid: boolean;
  code?: string;
  message?: string;
}

/**
 * Computes Monday (ISO weekday 1) for any YYYY-MM-DD date string using UTC calendar arithmetic.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function getIsoWeekMonday(localDateKey: string): string {
  const [y, m, d] = localDateKey.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) {
    throw new Error(`Invalid date key: ${localDateKey}`);
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  return addCalendarDays(localDateKey, offsetToMonday);
}

/**
 * Extracts YYYY-MM month key from YYYY-MM-DD.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function toMonthKey(localDateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDateKey)) {
    throw new Error(`Invalid date key: ${localDateKey}`);
  }
  return localDateKey.slice(0, 7);
}

/**
 * Builds the continuous Mon-Sun calendar week AND its month-bound slices (DR-002 Option C).
 * When a calendar week crosses a month boundary (e.g., 2026-11-30 Mon .. 2026-12-06 Sun),
 * `slices` yields one segment per month so goals and tasks never spill across months.
 * Time complexity: O(1) (fixed 7 days). Space complexity: O(1).
 */
export function getContinuousCalendarWeek(anyDateInWeek: string): ContinuousCalendarWeek {
  const monday = getIsoWeekMonday(anyDateInWeek);
  const allDates: string[] = [];
  for (let i = 0; i < 7; i++) {
    allDates.push(addCalendarDays(monday, i));
  }
  const sunday = allDates[6]!;

  const sliceMap = new Map<string, string[]>();
  for (const dateKey of allDates) {
    const mk = toMonthKey(dateKey);
    const list = sliceMap.get(mk);
    if (list) list.push(dateKey);
    else sliceMap.set(mk, [dateKey]);
  }

  const slices: CalendarWeekSlice[] = [];
  for (const [monthKey, dates] of sliceMap.entries()) {
    slices.push({
      monthKey,
      startDate: dates[0]!,
      endDate: dates[dates.length - 1]!,
      dates,
    });
  }

  return {
    monday,
    sunday,
    allDates,
    crossesMonthBoundary: slices.length > 1,
    slices,
  };
}

/**
 * Computes canonical period bounds for Year, Quarter, Month, Week (month-sliced), or Day.
 * For `week` goals, `periodKey` is `YYYY-MM:YYYY-MM-DD` where the first part is the owning
 * calendar month and the second part is the Monday of the continuous calendar week.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function deriveGoalPeriod(
  level: GoalLevel,
  periodKey: string,
): { monthKey: string | null; periodStart: string; periodEnd: string } | { error: string } {
  if (level === "year") {
    if (!/^\d{4}$/.test(periodKey)) return { error: "Year periodKey must be YYYY." };
    return { monthKey: null, periodStart: `${periodKey}-01-01`, periodEnd: `${periodKey}-12-31` };
  }

  if (level === "quarter") {
    const m = /^(\d{4})-Q([1-4])$/.exec(periodKey);
    if (!m) return { error: "Quarter periodKey must be YYYY-Q1..Q4." };
    const year = m[1]!;
    const q = Number(m[2]);
    const startMonth = (q - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const endDay = new Date(Date.UTC(Number(year), endMonth, 0)).getUTCDate();
    return {
      monthKey: null,
      periodStart: `${year}-${String(startMonth).padStart(2, "0")}-01`,
      periodEnd: `${year}-${String(endMonth).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`,
    };
  }

  if (level === "month") {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodKey);
    if (!m) return { error: "Month periodKey must be YYYY-MM." };
    const year = Number(m[1]);
    const month = Number(m[2]);
    const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      monthKey: periodKey,
      periodStart: `${periodKey}-01`,
      periodEnd: `${periodKey}-${String(endDay).padStart(2, "0")}`,
    };
  }

  if (level === "week") {
    // Canonical DR-002 Option C key: YYYY-MM:YYYY-MM-DD (monthKey:mondayDate)
    const m = /^(\d{4}-(?:0[1-9]|1[0-2])):(\d{4}-\d{2}-\d{2})$/.exec(periodKey);
    if (!m) {
      return { error: "Week periodKey must be YYYY-MM:YYYY-MM-DD (month:weekMonday)." };
    }
    const owningMonth = m[1]!;
    const weekStartCandidate = m[2]!;
    const week = getContinuousCalendarWeek(weekStartCandidate);
    if (week.monday !== weekStartCandidate) {
      return { error: `Week date ${weekStartCandidate} must be a Monday (expected ${week.monday}).` };
    }
    const slice = week.slices.find((s) => s.monthKey === owningMonth);
    if (!slice) {
      return {
        error: `Calendar week ${week.monday}..${week.sunday} does not overlap month ${owningMonth}.`,
      };
    }
    return {
      monthKey: owningMonth,
      periodStart: slice.startDate,
      periodEnd: slice.endDate,
    };
  }

  // day
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodKey)) {
    return { error: "Day periodKey must be YYYY-MM-DD." };
  }
  return {
    monthKey: toMonthKey(periodKey),
    periodStart: periodKey,
    periodEnd: periodKey,
  };
}

/**
 * Validates parent-child hierarchy, period containment, and strict DR-002 Option C
 * month-bound goal ownership (zero cross-month goal linkage).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function validateGoalHierarchy(
  candidate: GoalHierarchyCandidate,
  parent: ParentGoalSummary | null,
): ValidationResult {
  if (candidate.periodEnd < candidate.periodStart) {
    return { valid: false, code: "INVALID_PERIOD", message: "periodEnd cannot precede periodStart." };
  }

  // Month-bound levels MUST carry matching monthKey on both start and end dates
  if (candidate.level === "month" || candidate.level === "week" || candidate.level === "day") {
    if (!candidate.monthKey) {
      return {
        valid: false,
        code: "MONTH_KEY_REQUIRED",
        message: `${candidate.level} goals must specify a monthKey.`,
      };
    }
    if (
      toMonthKey(candidate.periodStart) !== candidate.monthKey ||
      toMonthKey(candidate.periodEnd) !== candidate.monthKey
    ) {
      return {
        valid: false,
        code: "CROSS_MONTH_GOAL_FORBIDDEN",
        message: `Goals are strictly month-bound (DR-002 Option C). Dates ${candidate.periodStart}..${candidate.periodEnd} cannot span outside ${candidate.monthKey}.`,
      };
    }
  }

  const expectedParentLevel = PARENT_LEVEL_MAP[candidate.level];

  if (candidate.level === "year") {
    if (candidate.parentGoalId !== null || parent !== null) {
      return { valid: false, code: "INVALID_PARENT", message: "Year goals cannot have a parent goal." };
    }
    return { valid: true };
  }

  if (!parent) {
    // Allow unlinked top-level quarter/month goals only if caller explicitly omitted parentGoalId?
    // Spec §4.2: quarterly connects to annual "where applicable"; weekly/day MUST sit under parent.
    if (candidate.level === "quarter" || candidate.level === "month") {
      if (candidate.parentGoalId !== null) {
        return { valid: false, code: "PARENT_NOT_FOUND", message: "Specified parent goal does not exist." };
      }
      return { valid: true };
    }
    return {
      valid: false,
      code: "PARENT_REQUIRED",
      message: `${candidate.level} goals must belong to a ${expectedParentLevel} parent goal.`,
    };
  }

  if (parent.level !== expectedParentLevel) {
    return {
      valid: false,
      code: "INVALID_PARENT_LEVEL",
      message: `A ${candidate.level} goal must link to a ${expectedParentLevel} parent (got ${parent.level}).`,
    };
  }

  // Period containment
  if (candidate.periodStart < parent.periodStart || candidate.periodEnd > parent.periodEnd) {
    return {
      valid: false,
      code: "PERIOD_OUTSIDE_PARENT",
      message: `${candidate.level} dates (${candidate.periodStart}..${candidate.periodEnd}) fall outside parent ${parent.level} (${parent.periodStart}..${parent.periodEnd}).`,
    };
  }

  // Strict DR-002 Option C month boundary check
  if (
    (candidate.level === "week" || candidate.level === "day") &&
    candidate.monthKey !== parent.monthKey
  ) {
    return {
      valid: false,
      code: "CROSS_MONTH_LINK_FORBIDDEN",
      message: `Cannot link a ${candidate.level} goal in ${candidate.monthKey} to a ${parent.level} goal in ${parent.monthKey}. Goals are strictly month-bound.`,
    };
  }

  return { valid: true };
}

/**
 * Validates that a daily task belongs strictly to a weekly goal in the SAME month
 * and falls inside that weekly goal's month-bounded date slice (DR-002 Option C).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function validateTaskPlacement(
  localDate: string,
  weeklyGoal: ParentGoalSummary,
): ValidationResult {
  if (weeklyGoal.level !== "week") {
    return {
      valid: false,
      code: "TASK_REQUIRES_WEEKLY_GOAL",
      message: "Every daily task must belong to exactly one weekly goal.",
    };
  }
  const taskMonth = toMonthKey(localDate);
  if (weeklyGoal.monthKey !== taskMonth) {
    return {
      valid: false,
      code: "CROSS_MONTH_TASK_FORBIDDEN",
      message: `Task on ${localDate} (${taskMonth}) cannot belong to weekly goal in ${weeklyGoal.monthKey}.`,
    };
  }
  if (localDate < weeklyGoal.periodStart || localDate > weeklyGoal.periodEnd) {
    return {
      valid: false,
      code: "TASK_DATE_OUTSIDE_WEEK",
      message: `Task date ${localDate} is outside weekly goal slice ${weeklyGoal.periodStart}..${weeklyGoal.periodEnd}.`,
    };
  }
  return { valid: true };
}

/**
 * Enforces REQ-008: maximum 3 active major quarterly priorities or 3 principal weekly priorities.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function validatePrincipalPriorityLimit(
  level: GoalLevel,
  isPrincipalPriority: boolean,
  status: GoalStatus,
  existingActivePrincipalCount: number,
): ValidationResult {
  if (!isPrincipalPriority || status !== "active") return { valid: true };
  if (level !== "quarter" && level !== "week") {
    return {
      valid: false,
      code: "PRIORITY_LEVEL_INVALID",
      message: "Principal priority slots apply only to quarterly and weekly goals.",
    };
  }
  if (existingActivePrincipalCount >= MAX_PRINCIPAL_PRIORITIES) {
    return {
      valid: false,
      code: "PRIORITY_LIMIT_EXCEEDED",
      message: `Maximum ${MAX_PRINCIPAL_PRIORITIES} active principal ${level} priorities allowed. Pause, complete, or demote one first.`,
    };
  }
  return { valid: true };
}

/**
 * Computes derived goal progress percentage strictly from source milestones or child goals
 * using fixed-precision Decimal arithmetic. Never accepts manual user override.
 * Time complexity: O(n) where n = milestones or child count.
 * Space complexity: O(1).
 */
export function computeDerivedProgressPercent(input: {
  milestones: Array<{ weight: string | number; isCompleted: boolean }>;
  childProgressPercents: number[];
  completedTasksCount?: number;
  totalTasksCount?: number;
}): { percent: number; source: "milestones" | "children" | "tasks" | "none" } {
  if (input.milestones.length > 0) {
    let totalWeight = new Decimal(0);
    let completedWeight = new Decimal(0);
    for (const ms of input.milestones) {
      const w = new Decimal(ms.weight);
      totalWeight = totalWeight.plus(w);
      if (ms.isCompleted) completedWeight = completedWeight.plus(w);
    }
    if (totalWeight.lte(0)) return { percent: 0, source: "milestones" };
    return {
      percent: completedWeight.div(totalWeight).times(100).toDecimalPlaces(2).toNumber(),
      source: "milestones",
    };
  }

  if (input.childProgressPercents.length > 0) {
    let sum = new Decimal(0);
    for (const p of input.childProgressPercents) {
      sum = sum.plus(Decimal.max(0, Decimal.min(100, new Decimal(p))));
    }
    return {
      percent: sum.div(input.childProgressPercents.length).toDecimalPlaces(2).toNumber(),
      source: "children",
    };
  }

  const total = input.totalTasksCount ?? 0;
  const completed = input.completedTasksCount ?? 0;
  if (total > 0) {
    return {
      percent: new Decimal(completed).div(total).times(100).toDecimalPlaces(2).toNumber(),
      source: "tasks",
    };
  }

  return { percent: 0, source: "none" };
}
