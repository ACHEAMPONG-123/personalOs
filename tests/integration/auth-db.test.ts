import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { resetServerEnvCache } from "@/server/config/env";
import { closeDb, getDb } from "@/server/db";
import { auditEvents, loginAttempts, sessions, users, userSettings } from "@/server/db/schema";
import {
  countRecentFailedLogins,
  createSession,
  getAuthenticatedContextFromToken,
  markSessionReauthenticated,
  recordLoginAttempt,
  revokeSession,
} from "@/server/auth/sessions";
import { hashPassword, verifyPassword } from "@/server/security/password";

describe("MySQL 8.4 auth & session integration (personal_os_test)", () => {
  const testEmail = "test-owner@personal-os.local";
  let testUserId = "";

  beforeAll(async () => {
    resetServerEnvCache();
    const db = getDb();
    // Clean only test fixture rows
    await db.delete(loginAttempts).where(eq(loginAttempts.email, testEmail));
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, testEmail));
    for (const row of existing) {
      await db.delete(sessions).where(eq(sessions.userId, row.id));
      await db.delete(userSettings).where(eq(userSettings.userId, row.id));
      await db.delete(auditEvents).where(eq(auditEvents.userId, row.id));
      await db.delete(users).where(eq(users.id, row.id));
    }

    testUserId = crypto.randomUUID();
    const now = new Date();
    const passwordHash = await hashPassword("IntegrationTestPass123!");
    await db.insert(users).values({
      id: testUserId,
      email: testEmail,
      displayName: "Test Owner",
      passwordHash,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(userSettings).values({
      id: crypto.randomUUID(),
      userId: testUserId,
      timezone: "Africa/Accra",
      weekStartDay: 1,
      theme: "dark",
      reportingCurrency: "USD",
      displayCurrency: "GHS",
      dailyReadingTargetPages: 30,
      dailyFocusUnitsTarget: 8,
      appLockEnabled: false,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(loginAttempts).where(eq(loginAttempts.email, testEmail));
    await db.delete(sessions).where(eq(sessions.userId, testUserId));
    await db.delete(userSettings).where(eq(userSettings.userId, testUserId));
    await db.delete(auditEvents).where(eq(auditEvents.userId, testUserId));
    await db.delete(users).where(eq(users.id, testUserId));
    await closeDb();
  });

  it("persists hashed credentials, creates session, validates, reauths, and revokes", async () => {
    const db = getDb();
    const [u] = await db.select().from(users).where(eq(users.id, testUserId));
    expect(u).toBeDefined();
    expect(await verifyPassword("IntegrationTestPass123!", u!.passwordHash)).toBe(true);

    const { rawToken, sessionId } = await createSession({
      userId: testUserId,
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
    });

    const ctx = await getAuthenticatedContextFromToken(rawToken);
    expect(ctx?.userId).toBe(testUserId);
    expect(ctx?.timezone).toBe("Africa/Accra");
    expect(ctx?.reauthFresh).toBe(true);

    const reauthAt = await markSessionReauthenticated(sessionId);
    expect(reauthAt).toBeInstanceOf(Date);

    await revokeSession(sessionId);
    const afterRevoke = await getAuthenticatedContextFromToken(rawToken);
    expect(afterRevoke).toBeNull();
  });

  it("counts failed login attempts inside the rolling window for rate limiting", async () => {
    await recordLoginAttempt({ email: testEmail, ipAddress: "192.168.2.50", succeeded: false });
    await recordLoginAttempt({ email: testEmail, ipAddress: "192.168.2.50", succeeded: false });
    await recordLoginAttempt({ email: testEmail, ipAddress: "192.168.2.50", succeeded: true });
    const count = await countRecentFailedLogins(testEmail, "192.168.2.50");
    expect(count).toBe(2);
  });
});
