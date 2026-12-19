import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import {
  createGoal,
  DomainRuleError,
  listGoalsWithDerivedProgress,
} from "@/server/modules/goals-service";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";
import type { GoalLevel } from "@/domain/goals/hierarchy";

export const dynamic = "force-dynamic";

const CreateGoalSchema = z
  .object({
    domainId: z.string().uuid(),
    parentGoalId: z.string().uuid().nullable().optional(),
    level: z.enum(["year", "quarter", "month", "week", "day"]),
    goalType: z.enum(["effort", "outcome"]),
    periodKey: z.string().min(4).max(20),
    title: z.string().min(2).max(200),
    resultStatement: z.string().min(5).max(2000),
    reason: z.string().min(3).max(2000),
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    measureLabel: z.string().min(1).max(120),
    targetValue: z.number().positive(),
    measureUnit: z.string().min(1).max(40),
    evidenceCriteria: z.string().min(3).max(2000),
    qualityCriteria: z.string().min(3).max(2000),
    resourcesNeeded: z.string().max(2000).nullable().optional(),
    nextAction: z.string().min(2).max(255),
    isPrincipalPriority: z.boolean().optional(),
    priorityRank: z.number().int().min(1).max(3).nullable().optional(),
    // Explicitly reject attempts to manually set progress
    progressPercent: z.never().optional(),
    progress: z.never().optional(),
  })
  .strict();

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const url = new URL(request.url);
  const level = url.searchParams.get("level") as GoalLevel | null;
  const periodKey = url.searchParams.get("periodKey") ?? undefined;
  const monthKey = url.searchParams.get("monthKey") ?? undefined;

  const goalsList = await listGoalsWithDerivedProgress(session.userId, {
    level: level && ["year", "quarter", "month", "week", "day"].includes(level) ? level : undefined,
    periodKey,
    monthKey,
  });

  return jsonSuccess({ goals: goalsList });
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  if (body && typeof body === "object" && ("progressPercent" in body || "progress" in body)) {
    return jsonError(
      422,
      "DERIVED_PROGRESS_READONLY",
      "Goal progress is strictly derived from milestones, child goals, or tasks and cannot be manually overwritten.",
    );
  }

  const parsed = CreateGoalSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Goal input is invalid or incomplete.", parsed.error.issues);
  }

  try {
    const result = await createGoal({
      userId: session.userId,
      domainId: parsed.data.domainId,
      parentGoalId: parsed.data.parentGoalId ?? null,
      level: parsed.data.level,
      goalType: parsed.data.goalType,
      periodKey: parsed.data.periodKey,
      title: parsed.data.title,
      resultStatement: parsed.data.resultStatement,
      reason: parsed.data.reason,
      deadline: parsed.data.deadline,
      measureLabel: parsed.data.measureLabel,
      targetValue: parsed.data.targetValue,
      measureUnit: parsed.data.measureUnit,
      evidenceCriteria: parsed.data.evidenceCriteria,
      qualityCriteria: parsed.data.qualityCriteria,
      resourcesNeeded: parsed.data.resourcesNeeded ?? null,
      nextAction: parsed.data.nextAction,
      isPrincipalPriority: parsed.data.isPrincipalPriority,
      priorityRank: parsed.data.priorityRank ?? null,
      ipAddress: getClientIp(request),
    });
    return jsonSuccess(result, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to create goal.");
  }
}
