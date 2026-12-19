import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { resolveSyncConflict } from "@/server/modules/sync-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const ResolveSchema = z.object({
  choice: z.enum(["keep_server", "apply_client"]),
  reason: z.string().max(1000).optional(),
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

  const parsed = ResolveSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Valid resolution choice required.");

  try {
    const res = await resolveSyncConflict({
      userId: session.userId,
      conflictId: id,
      choice: parsed.data.choice,
      timeZone: session.timezone,
      reason: parsed.data.reason,
    });
    return jsonSuccess(res);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to resolve sync conflict.");
  }
}
