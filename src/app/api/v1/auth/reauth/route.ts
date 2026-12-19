import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { users } from "@/server/db/schema";
import {
  getCurrentSession,
  markSessionReauthenticated,
  recordAuditEvent,
} from "@/server/auth/sessions";
import { verifyPassword } from "@/server/security/password";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";
import { logger } from "@/server/logging/logger";

const ReauthSchema = z.object({
  password: z.string().min(1).max(256),
});

/**
 * Confirms the owner's password to unlock sensitive operations (exports, disconnect, etc.)
 * for REAUTH_WINDOW_MINUTES.
 * Time complexity: O(N * r * p). Space complexity: O(N * r).
 */
export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  }

  const session = await getCurrentSession();
  if (!session) {
    return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = ReauthSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Password is required.");
  }

  try {
    const db = getDb();
    const rows = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    const row = rows[0];
    if (!row || !(await verifyPassword(parsed.data.password, row.passwordHash))) {
      return jsonError(401, "INVALID_CREDENTIALS", "Password confirmation failed.");
    }

    const reauthAt = await markSessionReauthenticated(session.sessionId);
    await recordAuditEvent({
      userId: session.userId,
      action: "auth.reauth",
      entityType: "session",
      entityId: session.sessionId,
      ipAddress: getClientIp(request),
    });

    return jsonSuccess({ reauthFresh: true, reauthAt: reauthAt.toISOString() });
  } catch (err) {
    logger.error("auth_reauth_error", { error: err });
    return jsonError(500, "INTERNAL_ERROR", "Unable to verify password right now.");
  }
}
