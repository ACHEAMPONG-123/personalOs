import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { users } from "@/server/db/schema";
import {
  buildSessionCookieOptions,
  countRecentFailedLogins,
  createSession,
  recordAuditEvent,
  recordLoginAttempt,
} from "@/server/auth/sessions";
import { verifyPassword } from "@/server/security/password";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";
import { isLoginRateLimited, normalizeEmail } from "@/domain/auth/policy";
import { logger } from "@/server/logging/logger";

const LoginSchema = z.object({
  email: z.string().email().max(191),
  password: z.string().min(1).max(256),
});

/**
 * Authenticates the single owner account and issues an HttpOnly, Secure, SameSite=Lax session.
 * Time complexity: O(N * r * p) for scrypt verification + O(log n) rate-limit query.
 * Space complexity: O(N * r).
 */
export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Valid email and password are required.");
  }

  const email = normalizeEmail(parsed.data.email);
  const ipAddress = getClientIp(request);

  try {
    const failedCount = await countRecentFailedLogins(email, ipAddress);
    if (isLoginRateLimited(failedCount)) {
      logger.warn("auth_login_rate_limited", { ipAddress });
      return jsonError(
        429,
        "RATE_LIMITED",
        "Too many failed login attempts. Please wait 15 minutes before trying again.",
      );
    }

    const db = getDb();
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const user = rows[0];
    const passwordMatches = user
      ? await verifyPassword(parsed.data.password, user.passwordHash)
      : false;

    if (!user || !user.isActive || !passwordMatches) {
      await recordLoginAttempt({ email, ipAddress, succeeded: false });
      logger.warn("auth_login_failed", { ipAddress });
      return jsonError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    await recordLoginAttempt({ email, ipAddress, succeeded: true });
    const { rawToken, expiresAt, sessionId } = await createSession({
      userId: user.id,
      ipAddress,
      userAgent: request.headers.get("user-agent"),
    });

    await recordAuditEvent({
      userId: user.id,
      action: "auth.login",
      entityType: "session",
      entityId: sessionId,
      ipAddress,
    });

    const response = jsonSuccess({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
      expiresAt: expiresAt.toISOString(),
    });
    response.cookies.set({ ...buildSessionCookieOptions(expiresAt), value: rawToken });
    return response;
  } catch (err) {
    logger.error("auth_login_error", { error: err });
    return jsonError(500, "INTERNAL_ERROR", "Unable to complete login right now.");
  }
}
