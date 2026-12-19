import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { addFixedCommitment } from "@/server/modules/execution-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const FixedCommitmentSchema = z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().min(2).max(180),
  category: z.enum(["class", "exam", "leadership", "family", "worship", "health", "travel", "other"]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.number().int().min(1).max(1440),
  notes: z.string().max(1000).nullable().optional(),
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
  const parsed = FixedCommitmentSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid fixed commitment payload.");

  try {
    const res = await addFixedCommitment({
      userId: session.userId,
      timeZone: session.timezone,
      ...parsed.data,
    });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to add fixed commitment.");
  }
}
