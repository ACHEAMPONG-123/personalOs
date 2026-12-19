import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { createMilestone, DomainRuleError } from "@/server/modules/goals-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const MilestoneSchema = z.object({
  title: z.string().min(2).max(200),
  weight: z.number().positive().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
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
  const parsed = MilestoneSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid milestone payload.", parsed.error.issues);

  try {
    const res = await createMilestone({ userId: session.userId, goalId: id, ...parsed.data });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to create milestone.");
  }
}
