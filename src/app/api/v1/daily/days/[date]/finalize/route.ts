import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { finalizeDay } from "@/server/modules/execution-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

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

  const res = await finalizeDay(session.userId, date, session.timezone, "manual_close");
  return jsonSuccess(res);
}
