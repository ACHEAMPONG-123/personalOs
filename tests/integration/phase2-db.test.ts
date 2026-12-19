import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { resetServerEnvCache } from "@/server/config/env";
import { closeDb, getDb } from "@/server/db";
import {
  auditEvents,
  constitutionVersions,
  goalMilestones,
  goals,
  goalStatusHistory,
  lifeDomains,
  tasks,
  taskTemplates,
  users,
} from "@/server/db/schema";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import {
  createGoal,
  createMilestone,
  createTask,
  DomainRuleError,
  instantiateTemplateIntoWeeklyGoal,
  listGoalsWithDerivedProgress,
  updateGoal,
} from "@/server/modules/goals-service";
import { hashPassword } from "@/server/security/password";

describe("MySQL 8.4 Phase 2 goals, constitution & Option C integration", () => {
  const testEmail = "phase2-test@personal-os.local";
  let userId = "";
  let swDomainId = "";

  async function cleanup() {
    const db = getDb();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, testEmail));
    for (const u of existing) {
      await db.delete(tasks).where(eq(tasks.userId, u.id));
      await db.delete(taskTemplates).where(eq(taskTemplates.userId, u.id));
      await db.delete(goalMilestones).where(eq(goalMilestones.userId, u.id));
      await db.delete(goalStatusHistory).where(eq(goalStatusHistory.userId, u.id));
      // Clear parentGoalId before deleting goals due to RESTRICT self-FK
      await db.update(goals).set({ parentGoalId: null }).where(eq(goals.userId, u.id));
      await db.delete(goals).where(eq(goals.userId, u.id));
      await db.delete(lifeDomains).where(eq(lifeDomains.userId, u.id));
      await db.delete(constitutionVersions).where(eq(constitutionVersions.userId, u.id));
      await db.delete(auditEvents).where(eq(auditEvents.userId, u.id));
      await db.delete(users).where(eq(users.id, u.id));
    }
  }

  beforeAll(async () => {
    resetServerEnvCache();
    await cleanup();
    const db = getDb();
    userId = crypto.randomUUID();
    const now = new Date();
    await db.insert(users).values({
      id: userId,
      email: testEmail,
      displayName: "Phase 2 Tester",
      passwordHash: await hashPassword("Phase2TestPass!"),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await cleanup();
    await closeDb();
  });

  it("seeds 10 life domains and Constitution v1.0 idempotently", async () => {
    const first = await ensureOwnerPhase2Defaults(userId);
    expect(first.domainsCreated).toBe(10);
    expect(first.constitutionCreated).toBe(true);

    const second = await ensureOwnerPhase2Defaults(userId);
    expect(second.domainsCreated).toBe(0);
    expect(second.constitutionCreated).toBe(false);

    const db = getDb();
    const domains = await db.select().from(lifeDomains).where(eq(lifeDomains.userId, userId));
    expect(domains).toHaveLength(10);
    swDomainId = domains.find((d) => d.slug === "software-development")!.id;
  });

  it("enforces hierarchy, Option C cross-month boundary, 3-priority limit, derived progress, and optimistic locking", async () => {
    const baseGoal = {
      userId,
      domainId: swDomainId,
      goalType: "outcome" as const,
      resultStatement: "Ship verifiable milestone with tests passing.",
      reason: "Advance full-stack capability.",
      measureLabel: "Deliverables",
      targetValue: 1,
      measureUnit: "release",
      evidenceCriteria: "Passing CI + demo.",
      qualityCriteria: "No known P0 defects.",
      nextAction: "Draft schema.",
    };

    const { id: yearId } = await createGoal({
      ...baseGoal,
      parentGoalId: null,
      level: "year",
      periodKey: "2026",
      deadline: "2026-12-31",
      title: "2026 Engineering",
    });

    const { id: q4Id } = await createGoal({
      ...baseGoal,
      parentGoalId: yearId,
      level: "quarter",
      periodKey: "2026-Q4",
      deadline: "2026-12-31",
      title: "Q4 Build",
      isPrincipalPriority: true,
    });

    const { id: novMonthId } = await createGoal({
      ...baseGoal,
      parentGoalId: q4Id,
      level: "month",
      periodKey: "2026-11",
      deadline: "2026-11-30",
      title: "November Release",
    });

    const { id: decMonthId } = await createGoal({
      ...baseGoal,
      parentGoalId: q4Id,
      level: "month",
      periodKey: "2026-12",
      deadline: "2026-12-31",
      title: "December Release",
    });

    // Cross-month week->month MUST fail
    await expect(
      createGoal({
        ...baseGoal,
        parentGoalId: novMonthId,
        level: "week",
        periodKey: "2026-12:2026-11-30",
        deadline: "2026-12-06",
        title: "Illegal Spill",
      }),
    ).rejects.toThrow(DomainRuleError);

    // Valid December slice under December month goal
    const { id: w1 } = await createGoal({
      ...baseGoal,
      parentGoalId: decMonthId,
      level: "week",
      periodKey: "2026-12:2026-11-30",
      deadline: "2026-12-06",
      title: "Dec W1 P1",
      isPrincipalPriority: true,
    });
    await createGoal({
      ...baseGoal,
      parentGoalId: decMonthId,
      level: "week",
      periodKey: "2026-12:2026-11-30",
      deadline: "2026-12-06",
      title: "Dec W1 P2",
      isPrincipalPriority: true,
    });
    await createGoal({
      ...baseGoal,
      parentGoalId: decMonthId,
      level: "week",
      periodKey: "2026-12:2026-11-30",
      deadline: "2026-12-06",
      title: "Dec W1 P3",
      isPrincipalPriority: true,
    });

    // 4th principal weekly priority MUST fail
    await expect(
      createGoal({
        ...baseGoal,
        parentGoalId: decMonthId,
        level: "week",
        periodKey: "2026-12:2026-11-30",
        deadline: "2026-12-06",
        title: "Dec W1 P4",
        isPrincipalPriority: true,
      }),
    ).rejects.toMatchObject({ code: "PRIORITY_LIMIT_EXCEEDED" });

    // Cross-month task placement on 2026-11-30 under Dec slice MUST fail
    await expect(
      createTask({
        userId,
        weeklyGoalId: w1,
        localDate: "2026-11-30",
        title: "Illegal Nov task in Dec slice",
        expectedOutput: "Should reject",
      }),
    ).rejects.toMatchObject({ code: "CROSS_MONTH_TASK_FORBIDDEN" });

    // Template instantiation into Dec slice (2026-12-01..2026-12-06) skips Monday 2026-11-30!
    const db = getDb();
    const tplId = crypto.randomUUID();
    const now = new Date();
    await db.insert(taskTemplates).values({
      id: tplId,
      userId,
      domainId: swDomainId,
      title: "Daily Build Block",
      expectedOutput: "Committed feature",
      estimatedMinutes: 90,
      daysOfWeekJson: [1, 2, 3], // Mon, Tue, Wed -> Mon is Nov 30 (skipped!), Tue/Wed are Dec 1-2
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    const instantiated = await instantiateTemplateIntoWeeklyGoal({
      userId,
      templateId: tplId,
      weeklyGoalId: w1,
    });
    expect(instantiated.createdTaskIds).toHaveLength(2);

    // Milestones drive derived progress
    const { id: ms1 } = await createMilestone({ userId, goalId: w1, title: "M1", weight: 1 });
    await createMilestone({ userId, goalId: w1, title: "M2", weight: 1 });
    await db.update(goalMilestones).set({ isCompleted: true }).where(eq(goalMilestones.id, ms1));

    const allGoals = await listGoalsWithDerivedProgress(userId);
    const w1View = allGoals.find((g) => g.id === w1)!;
    expect(w1View.progressPercent).toBe(50);
    expect(w1View.progressSource).toBe("milestones");

    // Optimistic version conflict
    const updated = await updateGoal({
      userId,
      goalId: w1,
      expectedVersion: 1,
      status: "paused",
      closeNote: "Testing history",
    });
    expect(updated.version).toBe(2);

    await expect(
      updateGoal({ userId, goalId: w1, expectedVersion: 1, status: "active" }),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });
});
