import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError, updateGoal } from "@/server/modules/goals-service";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const UpdateGoalSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    title: z.string().min(2).max(200).optional(),
    nextAction: z.string().min(2).max(255).optional(),
    status: z.enum(["active", "paused", "completed", "cancelled", "archived"]).optional(),
    isPrincipalPriority: z.boolean().optional(),
    priorityRank: z.number().int().min(1).max(3).nullable().optional(),
    closeNote: z.string().max(2000).nullable().optional(),
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { id } = await context.params;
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
      "Goal progress is derived from source records and cannot be overwritten manually.",
    );
  }

  const parsed = UpdateGoalSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid goal update payload.", parsed.error.issues);
  }

  try {
    const updated = await updateGoal({
      userId: session.userId,
      goalId: id,
      ...parsed.data,
      ipAddress: getClientIp(request),
    });
    return jsonSuccess(updated);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to update goal.");
  }
}
