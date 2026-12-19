import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { closeDb, getDb } from "@/server/db";
import { auditEvents, users, userSettings } from "@/server/db/schema";
import { hashPassword } from "@/server/security/password";
import { normalizeEmail, validatePasswordStrength } from "@/domain/auth/policy";
import { DEFAULT_TIMEZONE } from "@/domain/time/timezone";

/**
 * One-time bootstrap script creating the single owner account and default settings.
 * Refuses to overwrite an existing user or create a second account (single-user boundary).
 * Time complexity: O(N * r * p). Space complexity: O(N * r).
 */
async function main() {
  const rawEmail = process.env.OWNER_EMAIL ?? "";
  const displayName = (process.env.OWNER_NAME ?? "Owner").trim();
  let password = process.env.OWNER_BOOTSTRAP_PASSWORD ?? "";

  if (!rawEmail) {
    throw new Error("OWNER_EMAIL must be set in .env.local.");
  }

  const email = normalizeEmail(rawEmail);
  let generated = false;
  if (!password) {
    password = crypto.randomBytes(18).toString("base64url");
    generated = true;
  }

  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    throw new Error(strength.reason);
  }

  const db = getDb();
  const existingUsers = await db.select({ id: users.id, email: users.email }).from(users);
  if (existingUsers.length > 0) {
    const same = existingUsers.find((u) => u.email === email);
    if (same) {
      process.stdout.write(`Owner account already exists (${email}). No changes made.\n`);
      return;
    }
    throw new Error("Single-user invariant violation: an owner account already exists.");
  }

  const now = new Date();
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email,
      displayName,
      passwordHash,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(userSettings).values({
      id: crypto.randomUUID(),
      userId,
      timezone: DEFAULT_TIMEZONE,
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

    await tx.insert(auditEvents).values({
      id: crypto.randomUUID(),
      userId,
      action: "auth.owner_bootstrapped",
      entityType: "user",
      entityId: userId,
      createdAt: now,
    });
  });

  // Verify inserted row is retrievable
  const [created] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
  if (!created) throw new Error("Failed to verify seeded owner account.");

  process.stdout.write(`Owner account created for ${email}.\n`);
  if (generated) {
    process.stdout.write(`Temporary password (save now and change later): ${password}\n`);
  }
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => closeDb());
