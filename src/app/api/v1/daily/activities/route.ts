import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { recordActivityWithAttributions } from "@/server/modules/execution-service";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const ActivitySchema = z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  taskId: z.string().uuid().nullable().optional(),
  scheduledBlockNumber: z.number().int().min(1).max(7).nullable().optional(),
  title: z.string().min(2).max(200),
  definedOutput: z.string().min(2).max(255),
  actualOutput: z.string().max(2000).nullable().optional(),
  qualityStatus: z.enum(["pending", "met", "partial", "missed"]).default("met"),
  evidenceNote: z.string().max(2000).nullable().optional(),
  durationMinutes: z.number().min(0).max(1440).default(0),
  attributions: z
    .array(
      z.object({
        measureSlug: z.string().min(1).max(64),
        amount: z.number().nonnegative(),
      }),
    )
    .default([]),
  editReason: z.string().max(1000).nullable().optional(),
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
  const parsed = ActivitySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid activity payload.", parsed.error.issues);
  }

  try {
    const res = await recordActivityWithAttributions({
      userId: session.userId,
      timeZone: session.timezone,
      source: "manual",
      ...parsed.data,
      ipAddress: getClientIp(request),
    });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to record activity.");
  }
}
