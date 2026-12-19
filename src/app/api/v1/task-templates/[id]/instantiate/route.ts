import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import {
  DomainRuleError,
  instantiateTemplateIntoWeeklyGoal,
} from "@/server/modules/goals-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const InstantiateSchema = z.object({
  weeklyGoalId: z.string().uuid(),
});

export async function POST(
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
  const parsed = InstantiateSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "weeklyGoalId UUID is required.");

  try {
    const res = await instantiateTemplateIntoWeeklyGoal({
      userId: session.userId,
      templateId: id,
      weeklyGoalId: parsed.data.weeklyGoalId,
    });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to instantiate task template.");
  }
}
