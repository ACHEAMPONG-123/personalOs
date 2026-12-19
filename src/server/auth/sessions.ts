import crypto from "node:crypto";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/server/db";
import { auditEvents, loginAttempts, sessions, users, userSettings } from "@/server/db/schema";
import { generateOpaqueToken, hashOpaqueToken } from "@/server/security/password";
import { getServerEnv } from "@/server/config/env";
import { isReauthFresh, LOGIN_WINDOW_MINUTES } from "@/domain/auth/policy";

export const SESSION_COOKIE_NAME = "pos_session";

export interface AuthenticatedContext {
  sessionId: string;
  userId: string;
  email: string;
  displayName: string;
  timezone: string;
  lastReauthAt: Date | null;
  reauthFresh: boolean;
}

/**
 * Creates a new DB-backed session with SHA-256-hashed opaque token.
 * Time complexity: O(1) indexed insert. Space complexity: O(1).
 */
export async function createSession(params: {
  userId: string;
  ipAddress: string;
  userAgent: string | null;
}): Promise<{ rawToken: string; expiresAt: Date; sessionId: string }> {
  const db = getDb();
  const env = getServerEnv();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.SESSION_TTL_HOURS * 3_600_000);
  const { rawToken, tokenHash } = generateOpaqueToken();
  const sessionId = crypto.randomUUID();

  await db.insert(sessions).values({
    id: sessionId,
    userId: params.userId,
    tokenHash,
    ipAddress: params.ipAddress.slice(0, 64),
    userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
    lastReauthAt: now,
    expiresAt,
    revokedAt: null,
    createdAt: now,
    lastSeenAt: now,
  });

  return { rawToken, expiresAt, sessionId };
}

/**
 * Validates a raw session token from cookie and returns the authenticated owner context.
 * Updates lastSeenAt if older than 5 minutes to avoid unnecessary writes.
 * Time complexity: O(1) indexed lookup by token_hash. Space complexity: O(1).
 */
export async function getAuthenticatedContextFromToken(
  rawToken: string | undefined,
): Promise<AuthenticatedContext | null> {
  if (!rawToken || rawToken.length < 20) return null;
  const db = getDb();
  const env = getServerEnv();
  const now = new Date();
  const tokenHash = hashOpaqueToken(rawToken);

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      displayName: users.displayName,
      isActive: users.isActive,
      lastReauthAt: sessions.lastReauthAt,
      lastSeenAt: sessions.lastSeenAt,
      timezone: userSettings.timezone,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.isActive) return null;

  if (now.getTime() - row.lastSeenAt.getTime() > 5 * 60_000) {
    await db
      .update(sessions)
      .set({ lastSeenAt: now })
      .where(eq(sessions.id, row.sessionId));
  }

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    email: row.email,
    displayName: row.displayName,
    timezone: row.timezone ?? env.DEFAULT_TIMEZONE,
    lastReauthAt: row.lastReauthAt,
    reauthFresh: isReauthFresh(row.lastReauthAt, now, env.REAUTH_WINDOW_MINUTES),
  };
}

/**
 * Convenience helper for Server Components and Route Handlers.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function getCurrentSession(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getAuthenticatedContextFromToken(rawToken);
}

/**
 * Revokes an active session by ID.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function revokeSession(sessionId: string): Promise<void> {
  const db = getDb();
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

/**
 * Marks the current session as freshly re-authenticated.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function markSessionReauthenticated(sessionId: string): Promise<Date> {
  const db = getDb();
  const now = new Date();
  await db
    .update(sessions)
    .set({ lastReauthAt: now, lastSeenAt: now })
    .where(eq(sessions.id, sessionId));
  return now;
}

/**
 * Counts failed login attempts for an email + IP pair inside the rolling window.
 * Time complexity: O(log n) composite index scan. Space complexity: O(1).
 */
export async function countRecentFailedLogins(
  email: string,
  ipAddress: string,
): Promise<number> {
  const db = getDb();
  const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60_000);
  const rows = await db
    .select({ total: count() })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.email, email),
        eq(loginAttempts.ipAddress, ipAddress),
        eq(loginAttempts.succeeded, false),
        gt(loginAttempts.attemptedAt, since),
      ),
    );
  return rows[0]?.total ?? 0;
}

/**
 * Records a login attempt (success or failure) for rate-limiting and audit visibility.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function recordLoginAttempt(params: {
  email: string;
  ipAddress: string;
  succeeded: boolean;
}): Promise<void> {
  const db = getDb();
  await db.insert(loginAttempts).values({
    id: crypto.randomUUID(),
    email: params.email.slice(0, 191),
    ipAddress: params.ipAddress.slice(0, 64),
    succeeded: params.succeeded,
    attemptedAt: new Date(),
  });
}

/**
 * Appends an immutable audit event.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function recordAuditEvent(params: {
  userId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}): Promise<void> {
  const db = getDb();
  await db.insert(auditEvents).values({
    id: crypto.randomUUID(),
    userId: params.userId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ?? null,
    reason: params.reason ?? null,
    metadata: params.metadata ?? null,
    ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
    createdAt: new Date(),
  });
}

/**
 * Builds HttpOnly, Secure, SameSite=Lax cookie options for session cookies.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function buildSessionCookieOptions(expiresAt: Date) {
  const env = getServerEnv();
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}
