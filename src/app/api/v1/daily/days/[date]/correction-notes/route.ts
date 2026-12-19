import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { addCorrectionNote } from "@/server/modules/execution-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const CorrectionNoteSchema = z.object({
  noteText: z.string().min(5).max(3000),
  affectedMeasureSlug: z.string().max(64).nullable().optional(),
  claimedActualValue: z.number().nonnegative().nullable().optional(),
  evidenceNote: z.string().max(2000).nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ date: string }> },
) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { date } = await context.params;
  if (!z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(date).success) {
    return jsonError(400, "INVALID_DATE", "Date must be formatted YYYY-MM-DD.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = CorrectionNoteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Correction note text (min 5 chars) is required.");
  }

  const res = await addCorrectionNote({
    userId: session.userId,
    localDate: date,
    timeZone: session.timezone,
    ...parsed.data,
  });
  return jsonSuccess(res, 201);
}
