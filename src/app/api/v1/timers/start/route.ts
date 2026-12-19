import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { startTimer } from "@/server/modules/execution-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const StartTimerSchema = z.object({
  title: z.string().min(2).max(200),
  definedOutput: z.string().min(2).max(255),
  scheduledBlockNumber: z.number().int().min(1).max(7).nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  measureSlug: z.string().max(64).nullable().optional(),
});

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
  const parsed = StartTimerSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Timer title and defined output are required.");

  try {
    const res = await startTimer({
      userId: session.userId,
      timeZone: session.timezone,
      ...parsed.data,
    });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to start timer.");
  }
}
