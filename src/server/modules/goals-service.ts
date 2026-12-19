import crypto from "node:crypto";
import { and, asc, count, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  goalMilestones,
  goals,
  goalStatusHistory,
  lifeDomains,
  tasks,
  taskTemplates,
} from "@/server/db/schema";
import { recordAuditEvent } from "@/server/auth/sessions";
import {
  computeDerivedProgressPercent,
  deriveGoalPeriod,
  getContinuousCalendarWeek,
  toMonthKey,
  validateGoalHierarchy,
  validatePrincipalPriorityLimit,
  validateTaskPlacement,
  type GoalLevel,
  type GoalStatus,
  type GoalType,
  type ParentGoalSummary,
} from "@/domain/goals/hierarchy";

export class DomainRuleError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface GoalWithProgress {
  id: string;
  domainId: string;
  domainName: string;
  parentGoalId: string | null;
  level: GoalLevel;
  goalType: GoalType;
  periodKey: string;
  monthKey: string | null;
  periodStart: string;
  periodEnd: string;
  title: string;
  resultStatement: string;
  reason: string;
  deadline: string;
  measureLabel: string;
  targetValue: string;
  measureUnit: string;
  evidenceCriteria: string;
  qualityCriteria: string;
  resourcesNeeded: string | null;
  nextAction: string;
  isPrincipalPriority: boolean;
  priorityRank: number | null;
  status: GoalStatus;
  version: number;
  closeNote: string | null;
  progressPercent: number;
  progressSource: "milestones" | "children" | "tasks" | "none";
  milestones: Array<{
    id: string;
    title: string;
    weight: string;
    dueDate: string | null;
    evidenceNote: string | null;
    isCompleted: boolean;
    sortOrder: number;
  }>;
  taskStats: { total: number; completed: number };
}

/**
 * Loads all goals for an owner (optionally filtered by level/periodKey/monthKey)
 * and computes derived progress bottom-up in O(G + M + T) with ZERO N+1 queries.
 * Space complexity: O(G + M + T).
 */
export async function listGoalsWithDerivedProgress(
  userId: string,
  filters?: { level?: GoalLevel; periodKey?: string; monthKey?: string },
): Promise<GoalWithProgress[]> {
  const db = getDb();

  const [allDomains, allGoals, allMilestones, allTasks] = await Promise.all([
    db
      .select({ id: lifeDomains.id, name: lifeDomains.name })
      .from(lifeDomains)
      .where(eq(lifeDomains.userId, userId)),
    db
      .select()
      .from(goals)
      .where(eq(goals.userId, userId))
      .orderBy(asc(goals.periodStart), asc(goals.priorityRank), asc(goals.createdAt)),
    db
      .select()
      .from(goalMilestones)
      .where(eq(goalMilestones.userId, userId))
      .orderBy(asc(goalMilestones.sortOrder), asc(goalMilestones.createdAt)),
    db
      .select({
        id: tasks.id,
        weeklyGoalId: tasks.weeklyGoalId,
        isCompleted: tasks.isCompleted,
        status: tasks.status,
      })
      .from(tasks)
      .where(eq(tasks.userId, userId)),
  ]);

  const domainMap = new Map(allDomains.map((d) => [d.id, d.name]));

  const milestoneMap = new Map<string, typeof allMilestones>();
  for (const ms of allMilestones) {
    const arr = milestoneMap.get(ms.goalId);
    if (arr) arr.push(ms);
    else milestoneMap.set(ms.goalId, [ms]);
  }

  const taskStatsMap = new Map<string, { total: number; completed: number }>();
  for (const t of allTasks) {
    if (t.status === "cancelled") continue;
    const stats = taskStatsMap.get(t.weeklyGoalId) ?? { total: 0, completed: 0 };
    stats.total++;
    if (t.isCompleted) stats.completed++;
    taskStatsMap.set(t.weeklyGoalId, stats);
  }

  const childrenMap = new Map<string, string[]>();
  for (const g of allGoals) {
    if (g.parentGoalId) {
      const list = childrenMap.get(g.parentGoalId);
      if (list) list.push(g.id);
      else childrenMap.set(g.parentGoalId, [g.id]);
    }
  }

  const goalById = new Map(allGoals.map((g) => [g.id, g]));
  const progressCache = new Map<string, { percent: number; source: "milestones" | "children" | "tasks" | "none" }>();

  function resolveProgress(goalId: string, visited = new Set<string>()) {
    const cached = progressCache.get(goalId);
    if (cached) return cached;
    if (visited.has(goalId)) return { percent: 0, source: "none" as const };
    visited.add(goalId);

    const ms = milestoneMap.get(goalId) ?? [];
    const childIds = childrenMap.get(goalId) ?? [];
    const childPercents = childIds
      .filter((cid) => goalById.get(cid)?.status !== "cancelled")
      .map((cid) => resolveProgress(cid, visited).percent);
    const tStats = taskStatsMap.get(goalId) ?? { total: 0, completed: 0 };

    const computed = computeDerivedProgressPercent({
      milestones: ms.map((m) => ({ weight: m.weight, isCompleted: m.isCompleted })),
      childProgressPercents: childPercents,
      completedTasksCount: tStats.completed,
      totalTasksCount: tStats.total,
    });
    progressCache.set(goalId, computed);
    return computed;
  }

  const filtered = allGoals.filter((g) => {
    if (filters?.level && g.level !== filters.level) return false;
    if (filters?.periodKey && g.periodKey !== filters.periodKey) return false;
    if (filters?.monthKey && g.monthKey !== filters.monthKey) return false;
    return true;
  });

  return filtered.map((g) => {
    const prog = resolveProgress(g.id);
    const ms = milestoneMap.get(g.id) ?? [];
    const tStats = taskStatsMap.get(g.id) ?? { total: 0, completed: 0 };
    return {
      id: g.id,
      domainId: g.domainId,
      domainName: domainMap.get(g.domainId) ?? "Unknown",
      parentGoalId: g.parentGoalId,
      level: g.level as GoalLevel,
      goalType: g.goalType as GoalType,
      periodKey: g.periodKey,
      monthKey: g.monthKey,
      periodStart: g.periodStart,
      periodEnd: g.periodEnd,
      title: g.title,
      resultStatement: g.resultStatement,
      reason: g.reason,
      deadline: g.deadline,
      measureLabel: g.measureLabel,
      targetValue: String(g.targetValue),
      measureUnit: g.measureUnit,
      evidenceCriteria: g.evidenceCriteria,
      qualityCriteria: g.qualityCriteria,
      resourcesNeeded: g.resourcesNeeded,
      nextAction: g.nextAction,
      isPrincipalPriority: g.isPrincipalPriority,
      priorityRank: g.priorityRank,
      status: g.status as GoalStatus,
      version: g.version,
      closeNote: g.closeNote,
      progressPercent: prog.percent,
      progressSource: prog.source,
      milestones: ms.map((m) => ({
        id: m.id,
        title: m.title,
        weight: String(m.weight),
        dueDate: m.dueDate,
        evidenceNote: m.evidenceNote,
        isCompleted: m.isCompleted,
        sortOrder: m.sortOrder,
      })),
      taskStats: tStats,
    };
  });
}

export interface CreateGoalInput {
  userId: string;
  domainId: string;
  parentGoalId: string | null;
  level: GoalLevel;
  goalType: GoalType;
  periodKey: string;
  title: string;
  resultStatement: string;
  reason: string;
  deadline: string;
  measureLabel: string;
  targetValue: number;
  measureUnit: string;
  evidenceCriteria: string;
  qualityCriteria: string;
  resourcesNeeded?: string | null;
  nextAction: string;
  isPrincipalPriority?: boolean;
  priorityRank?: number | null;
  ipAddress?: string | null;
}

/**
 * Creates a validated goal enforcing hierarchy, DR-002 Option C month boundary,
 * domain ownership, and max 3 active principal priorities in a single transaction.
 * Time complexity: O(1) indexed checks + insert. Space complexity: O(1).
 */
export async function createGoal(input: CreateGoalInput): Promise<{ id: string }> {
  const period = deriveGoalPeriod(input.level, input.periodKey);
  if ("error" in period) {
    throw new DomainRuleError(422, "INVALID_PERIOD_KEY", period.error);
  }

  const db = getDb();

  // Verify domain ownership
  const [domain] = await db
    .select({ id: lifeDomains.id })
    .from(lifeDomains)
    .where(and(eq(lifeDomains.id, input.domainId), eq(lifeDomains.userId, input.userId)))
    .limit(1);
  if (!domain) {
    throw new DomainRuleError(404, "DOMAIN_NOT_FOUND", "Selected life domain was not found.");
  }

  // Verify parent goal if provided
  let parentSummary: ParentGoalSummary | null = null;
  if (input.parentGoalId) {
    const [parentRow] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, input.parentGoalId), eq(goals.userId, input.userId)))
      .limit(1);
    if (!parentRow) {
      throw new DomainRuleError(404, "PARENT_NOT_FOUND", "Parent goal was not found.");
    }
    parentSummary = {
      id: parentRow.id,
      level: parentRow.level as GoalLevel,
      periodKey: parentRow.periodKey,
      monthKey: parentRow.monthKey,
      periodStart: parentRow.periodStart,
      periodEnd: parentRow.periodEnd,
      status: parentRow.status as GoalStatus,
    };
  }

  const hierarchyCheck = validateGoalHierarchy(
    {
      level: input.level,
      periodKey: input.periodKey,
      monthKey: period.monthKey,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      parentGoalId: input.parentGoalId,
    },
    parentSummary,
  );
  if (!hierarchyCheck.valid) {
    throw new DomainRuleError(422, hierarchyCheck.code ?? "HIERARCHY_INVALID", hierarchyCheck.message!);
  }

  const isPrincipal = Boolean(input.isPrincipalPriority);
  if (isPrincipal) {
    const [{ total }] = (await db
      .select({ total: count() })
      .from(goals)
      .where(
        and(
          eq(goals.userId, input.userId),
          eq(goals.level, input.level),
          eq(goals.periodKey, input.periodKey),
          eq(goals.isPrincipalPriority, true),
          eq(goals.status, "active"),
        ),
      )) as [{ total: number }];

    const prioCheck = validatePrincipalPriorityLimit(input.level, true, "active", total);
    if (!prioCheck.valid) {
      throw new DomainRuleError(422, prioCheck.code ?? "PRIORITY_LIMIT_EXCEEDED", prioCheck.message!);
    }
  }

  const id = crypto.randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(goals).values({
      id,
      userId: input.userId,
      domainId: input.domainId,
      parentGoalId: input.parentGoalId,
      level: input.level,
      goalType: input.goalType,
      periodKey: input.periodKey,
      monthKey: period.monthKey,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      title: input.title.trim(),
      resultStatement: input.resultStatement.trim(),
      reason: input.reason.trim(),
      deadline: input.deadline,
      measureLabel: input.measureLabel.trim(),
      targetValue: input.targetValue.toFixed(4),
      measureUnit: input.measureUnit.trim(),
      evidenceCriteria: input.evidenceCriteria.trim(),
      qualityCriteria: input.qualityCriteria.trim(),
      resourcesNeeded: input.resourcesNeeded?.trim() || null,
      nextAction: input.nextAction.trim(),
      isPrincipalPriority: isPrincipal,
      priorityRank: isPrincipal ? (input.priorityRank ?? 1) : null,
      status: "active",
      version: 1,
      closedAt: null,
      closeNote: null,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(goalStatusHistory).values({
      id: crypto.randomUUID(),
      userId: input.userId,
      goalId: id,
      fromStatus: null,
      toStatus: "active",
      note: "Goal created",
      changedAt: now,
    });
  });

  await recordAuditEvent({
    userId: input.userId,
    action: "goal.create",
    entityType: "goal",
    entityId: id,
    metadata: { level: input.level, periodKey: input.periodKey, isPrincipal },
    ipAddress: input.ipAddress,
  });

  return { id };
}

/**
 * Updates a goal's status, principal priority flag, or planning fields with
 * optimistic version check and status-history audit preservation.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function updateGoal(params: {
  userId: string;
  goalId: string;
  expectedVersion: number;
  title?: string;
  nextAction?: string;
  status?: GoalStatus;
  isPrincipalPriority?: boolean;
  priorityRank?: number | null;
  closeNote?: string | null;
  ipAddress?: string | null;
}): Promise<{ id: string; version: number; status: GoalStatus }> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, params.goalId), eq(goals.userId, params.userId)))
    .limit(1);

  if (!existing) {
    throw new DomainRuleError(404, "GOAL_NOT_FOUND", "Goal not found.");
  }
  if (existing.version !== params.expectedVersion) {
    throw new DomainRuleError(
      409,
      "VERSION_CONFLICT",
      "This goal was modified elsewhere. Refresh and try again.",
    );
  }

  const nextStatus = params.status ?? (existing.status as GoalStatus);
  const nextIsPrincipal =
    params.isPrincipalPriority !== undefined
      ? params.isPrincipalPriority
      : existing.isPrincipalPriority;

  if (nextIsPrincipal && nextStatus === "active") {
    const [{ total }] = (await db
      .select({ total: count() })
      .from(goals)
      .where(
        and(
          eq(goals.userId, params.userId),
          eq(goals.level, existing.level),
          eq(goals.periodKey, existing.periodKey),
          eq(goals.isPrincipalPriority, true),
          eq(goals.status, "active"),
          ne(goals.id, existing.id),
        ),
      )) as [{ total: number }];

    const prioCheck = validatePrincipalPriorityLimit(
      existing.level as GoalLevel,
      true,
      "active",
      total,
    );
    if (!prioCheck.valid) {
      throw new DomainRuleError(422, prioCheck.code ?? "PRIORITY_LIMIT_EXCEEDED", prioCheck.message!);
    }
  }

  const now = new Date();
  const nextVersion = existing.version + 1;
  const isClosing =
    (nextStatus === "completed" || nextStatus === "cancelled" || nextStatus === "archived") &&
    existing.status !== nextStatus;

  await db.transaction(async (tx) => {
    await tx
      .update(goals)
      .set({
        title: params.title !== undefined ? params.title.trim() : existing.title,
        nextAction: params.nextAction !== undefined ? params.nextAction.trim() : existing.nextAction,
        status: nextStatus,
        isPrincipalPriority: nextIsPrincipal,
        priorityRank: nextIsPrincipal ? (params.priorityRank ?? existing.priorityRank ?? 1) : null,
        closedAt: isClosing ? now : existing.closedAt,
        closeNote: params.closeNote !== undefined ? params.closeNote : existing.closeNote,
        version: nextVersion,
        updatedAt: now,
      })
      .where(and(eq(goals.id, existing.id), eq(goals.userId, params.userId)));

    if (nextStatus !== existing.status) {
      await tx.insert(goalStatusHistory).values({
        id: crypto.randomUUID(),
        userId: params.userId,
        goalId: existing.id,
        fromStatus: existing.status,
        toStatus: nextStatus,
        note: params.closeNote ?? null,
        changedAt: now,
      });
    }
  });

  await recordAuditEvent({
    userId: params.userId,
    action: "goal.update",
    entityType: "goal",
    entityId: existing.id,
    reason: params.closeNote ?? null,
    metadata: { fromStatus: existing.status, toStatus: nextStatus, version: nextVersion },
    ipAddress: params.ipAddress,
  });

  return { id: existing.id, version: nextVersion, status: nextStatus };
}

/**
 * Adds a milestone under a goal (used for derived outcome-goal progress).
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function createMilestone(params: {
  userId: string;
  goalId: string;
  title: string;
  weight?: number;
  dueDate?: string | null;
}): Promise<{ id: string }> {
  const db = getDb();
  const [goal] = await db
    .select({ id: goals.id })
    .from(goals)
    .where(and(eq(goals.id, params.goalId), eq(goals.userId, params.userId)))
    .limit(1);
  if (!goal) throw new DomainRuleError(404, "GOAL_NOT_FOUND", "Goal not found.");

  const [{ total }] = (await db
    .select({ total: count() })
    .from(goalMilestones)
    .where(eq(goalMilestones.goalId, params.goalId))) as [{ total: number }];

  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(goalMilestones).values({
    id,
    userId: params.userId,
    goalId: params.goalId,
    title: params.title.trim(),
    weight: (params.weight ?? 1).toFixed(4),
    dueDate: params.dueDate ?? null,
    evidenceNote: null,
    isCompleted: false,
    completedAt: null,
    sortOrder: total + 1,
    createdAt: now,
    updatedAt: now,
  });
  return { id };
}

/**
 * Creates a daily task strictly attached to a month-matched weekly goal (no orphan tasks).
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function createTask(params: {
  userId: string;
  weeklyGoalId: string;
  localDate: string;
  title: string;
  expectedOutput: string;
  qualityCriteria?: string | null;
  estimatedMinutes?: number;
  templateId?: string | null;
  domainId?: string;
}): Promise<{ id: string }> {
  const db = getDb();
  const [weeklyGoal] = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, params.weeklyGoalId), eq(goals.userId, params.userId)))
    .limit(1);

  if (!weeklyGoal) {
    throw new DomainRuleError(404, "WEEKLY_GOAL_NOT_FOUND", "Weekly goal not found.");
  }

  const placement = validateTaskPlacement(params.localDate, {
    id: weeklyGoal.id,
    level: weeklyGoal.level as GoalLevel,
    periodKey: weeklyGoal.periodKey,
    monthKey: weeklyGoal.monthKey,
    periodStart: weeklyGoal.periodStart,
    periodEnd: weeklyGoal.periodEnd,
    status: weeklyGoal.status as GoalStatus,
  });
  if (!placement.valid) {
    throw new DomainRuleError(422, placement.code ?? "INVALID_TASK_PLACEMENT", placement.message!);
  }

  const domainId = params.domainId ?? weeklyGoal.domainId;
  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(tasks).values({
    id,
    userId: params.userId,
    weeklyGoalId: weeklyGoal.id,
    templateId: params.templateId ?? null,
    domainId,
    localDate: params.localDate,
    monthKey: toMonthKey(params.localDate),
    title: params.title.trim(),
    expectedOutput: params.expectedOutput.trim(),
    qualityCriteria: params.qualityCriteria?.trim() || null,
    evidenceNote: null,
    estimatedMinutes: params.estimatedMinutes ?? 90,
    status: "pending",
    isCompleted: false,
    completedAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  return { id };
}

/**
 * Instantiates a recurring task template into a selected month-bound weekly goal.
 * Respects DR-002 Option C: only generates dates that fall inside the weekly goal's slice.
 * Time complexity: O(7) = O(1). Space complexity: O(1).
 */
export async function instantiateTemplateIntoWeeklyGoal(params: {
  userId: string;
  templateId: string;
  weeklyGoalId: string;
}): Promise<{ createdTaskIds: string[] }> {
  const db = getDb();
  const [[template], [weeklyGoal]] = await Promise.all([
    db
      .select()
      .from(taskTemplates)
      .where(and(eq(taskTemplates.id, params.templateId), eq(taskTemplates.userId, params.userId)))
      .limit(1),
    db
      .select()
      .from(goals)
      .where(and(eq(goals.id, params.weeklyGoalId), eq(goals.userId, params.userId)))
      .limit(1),
  ]);

  if (!template) throw new DomainRuleError(404, "TEMPLATE_NOT_FOUND", "Task template not found.");
  if (!weeklyGoal || weeklyGoal.level !== "week") {
    throw new DomainRuleError(422, "WEEKLY_GOAL_REQUIRED", "Template must instantiate into a weekly goal.");
  }

  const daysOfWeek = Array.isArray(template.daysOfWeekJson)
    ? (template.daysOfWeekJson as number[])
    : [];
  const week = getContinuousCalendarWeek(weeklyGoal.periodStart);
  const createdTaskIds: string[] = [];

  for (const dateKey of week.allDates) {
    if (dateKey < weeklyGoal.periodStart || dateKey > weeklyGoal.periodEnd) continue;
    const [y, m, d] = dateKey.split("-").map(Number);
    const jsDay = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
    const isoDay = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
    if (!daysOfWeek.includes(isoDay)) continue;

    const existing = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, params.userId),
          eq(tasks.templateId, template.id),
          eq(tasks.weeklyGoalId, weeklyGoal.id),
          eq(tasks.localDate, dateKey),
        ),
      )
      .limit(1);
    if (existing.length > 0) continue;

    const { id } = await createTask({
      userId: params.userId,
      weeklyGoalId: weeklyGoal.id,
      templateId: template.id,
      domainId: template.domainId,
      localDate: dateKey,
      title: template.title,
      expectedOutput: template.expectedOutput,
      qualityCriteria: template.qualityCriteria,
      estimatedMinutes: template.estimatedMinutes,
    });
    createdTaskIds.push(id);
  }

  return { createdTaskIds };
}

/**
 * Lists tasks for a date range or weekly goal.
 * Time complexity: O(t log t). Space complexity: O(t).
 */
export async function listTasksForUser(
  userId: string,
  filters?: { weeklyGoalId?: string; monthKey?: string; localDate?: string },
) {
  const db = getDb();
  const rows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(asc(tasks.localDate), desc(tasks.createdAt));

  return rows.filter((t) => {
    if (filters?.weeklyGoalId && t.weeklyGoalId !== filters.weeklyGoalId) return false;
    if (filters?.monthKey && t.monthKey !== filters.monthKey) return false;
    if (filters?.localDate && t.localDate !== filters.localDate) return false;
    return true;
  });
}
