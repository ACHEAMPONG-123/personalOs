import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { eq, isNull, and } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { closeDb, getDb } from "@/server/db";
import { auditEvents, sessions, users } from "@/server/db/schema";
import { hashPassword } from "@/server/security/password";
import { normalizeEmail, validatePasswordStrength } from "@/domain/auth/policy";

/**
 * Local physical-access password reset utility (no external email server required).
 * Revokes all active sessions immediately.
 * Usage: npm run auth:reset-password -- <email> <new-password>
 * Time complexity: O(N * r * p). Space complexity: O(N * r).
 */
async function main() {
  const emailArg = process.argv[2];
  const passwordArg = process.argv[3];

  if (!emailArg || !passwordArg) {
    throw new Error("Usage: npm run auth:reset-password -- <email> <new-password>");
  }

  const strength = validatePasswordStrength(passwordArg);
  if (!strength.valid) throw new Error(strength.reason);

  const email = normalizeEmail(emailArg);
  const db = getDb();
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  const user = rows[0];
  if (!user) throw new Error(`No owner account found for ${email}.`);

  const now = new Date();
  const newHash = await hashPassword(passwordArg);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: newHash, updatedAt: now })
      .where(eq(users.id, user.id));

    await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));

    await tx.insert(auditEvents).values({
      id: crypto.randomUUID(),
      userId: user.id,
      action: "auth.password_reset_cli",
      entityType: "user",
      entityId: user.id,
      reason: "Local CLI recovery",
      createdAt: now,
    });
  });

  process.stdout.write(`Password updated and all active sessions revoked for ${email}.\n`);
}

main()
  .catch((err) => {
    console.error("Reset failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => closeDb());
