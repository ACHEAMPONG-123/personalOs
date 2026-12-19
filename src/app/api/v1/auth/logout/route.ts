import {
  getCurrentSession,
  recordAuditEvent,
  revokeSession,
  SESSION_COOKIE_NAME,
} from "@/server/auth/sessions";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";
import { getServerEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

/**
 * Revokes the active DB session and clears the session cookie.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  }

  try {
    const session = await getCurrentSession();
    if (session) {
      await revokeSession(session.sessionId);
      await recordAuditEvent({
        userId: session.userId,
        action: "auth.logout",
        entityType: "session",
        entityId: session.sessionId,
        ipAddress: getClientIp(request),
      });
    }

    const env = getServerEnv();
    const response = jsonSuccess({ loggedOut: true });
    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: "",
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    logger.error("auth_logout_error", { error: err });
    return jsonError(500, "INTERNAL_ERROR", "Unable to log out right now.");
  }
}
