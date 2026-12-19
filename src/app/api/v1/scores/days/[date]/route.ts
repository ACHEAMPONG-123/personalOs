import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { getDayExecutionSummary } from "@/server/modules/execution-service";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ date: string }> },
) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { date } = await context.params;
  if (!z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(date).success) {
    return jsonError(400, "INVALID_DATE", "Date must be formatted YYYY-MM-DD.");
  }

  const summary = await getDayExecutionSummary(session.userId, date, session.timezone);
  return jsonSuccess({
    localDate: date,
    dayState: summary.day.dayState,
    locked: summary.locked,
    configVersionId: summary.configVersionId,
    score: summary.score,
    revisions: summary.revisions,
    correctionNotes: summary.correctionNotes,
  });
}
