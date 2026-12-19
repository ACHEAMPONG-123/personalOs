import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { stopTimer } from "@/server/modules/execution-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const StopTimerSchema = z.object({
  actualOutput: z.string().max(2000).nullable().optional(),
  qualityStatus: z.enum(["pending", "met", "partial", "missed"]).default("met"),
  evidenceNote: z.string().max(2000).nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { id } = await context.params;
  let body: unknown = {};
  try {
    const text = await request.text();
    if (text) body = JSON.parse(text);
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = StopTimerSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid stop-timer payload.");

  try {
    const res = await stopTimer({
      userId: session.userId,
      timerId: id,
      ...parsed.data,
    });
    return jsonSuccess(res);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to stop timer.");
  }
}
