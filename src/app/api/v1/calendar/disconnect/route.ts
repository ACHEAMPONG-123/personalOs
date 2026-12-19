import { getCurrentSession } from "@/server/auth/sessions";
import { disconnectGoogleCalendar } from "@/server/modules/calendar-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  await disconnectGoogleCalendar(session.userId);
  return jsonSuccess({ disconnected: true });
}
