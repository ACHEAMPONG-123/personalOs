import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { updateOrVoidActivity } from "@/server/modules/execution-service";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const PatchActivitySchema = z.object({
  expectedVersion: z.number().int().min(1),
  title: z.string().min(2).max(200).optional(),
  actualOutput: z.string().max(2000).nullable().optional(),
  qualityStatus: z.enum(["pending", "met", "partial", "missed"]).optional(),
  evidenceNote: z.string().max(2000).nullable().optional(),
  isVoided: z.boolean().optional(),
  voidReason: z.string().max(1000).nullable().optional(),
  editReason: z.string().max(1000).nullable().optional(),
});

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

  const parsed = PatchActivitySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid activity update payload.", parsed.error.issues);
  }

  try {
    const res = await updateOrVoidActivity({
      userId: session.userId,
      activityId: id,
      timeZone: session.timezone,
      ...parsed.data,
      ipAddress: getClientIp(request),
    });
    return jsonSuccess(res);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to update activity.");
  }
}
