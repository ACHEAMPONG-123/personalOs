import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { resetServerEnvCache } from "@/server/config/env";
import { closeDb, getDb } from "@/server/db";
import {
  correctiveActions,
  missedCommitments,
  reviews,
  separateMeasurements,
  users,
  xpLedger,
} from "@/server/db/schema";
import {
  getAccountabilityState,
  getReviewsAndAnalyticsState,
  logMissedCommitmentWithAction,
  saveStructuredReview,
} from "@/server/modules/reviews-service";
import { hashPassword } from "@/server/security/password";

describe("MySQL 8.4 Phase 7 Accountability, Reviews, XP & Separate Systems integration", () => {
  const testEmail = "phase78-test@personal-os.local";
  let userId = "";

  async function cleanup() {
    const db = getDb();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, testEmail));
    for (const u of existing) {
      await db.delete(correctiveActions).where(eq(correctiveActions.userId, u.id));
      await db.delete(missedCommitments).where(eq(missedCommitments.userId, u.id));
      await db.delete(reviews).where(eq(reviews.userId, u.id));
      await db.delete(xpLedger).where(eq(xpLedger.userId, u.id));
      await db.delete(separateMeasurements).where(eq(separateMeasurements.userId, u.id));
      await db.delete(users).where(eq(users.id, u.id));
    }
  }

  beforeAll(async () => {
    resetServerEnvCache();
    await cleanup();
    const db = getDb();
    userId = crypto.randomUUID();
    const now = new Date();
    await db.insert(users).values({
      id: userId,
      email: testEmail,
      displayName: "Phase 7-8 Tester",
      passwordHash: await hashPassword("Phase78TestPass!"),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await cleanup();
    await closeDb();
  });

  it("records missed commitments, corrective actions, pattern counts, structured reviews, and XP", async () => {
    await logMissedCommitmentWithAction({
      userId,
      localDate: "2026-12-19",
      plannedDescription: "Block 1 coding",
      actualDescription: "Checked phone for 25 min",
      reasonCategory: "distraction",
      writtenExplanation: "Phone was on desk during block",
      underlyingCause: "Environment friction not removed",
      isAvoidable: true,
      correctiveActionText: "Place phone in another room before starting timer",
      dueDate: "2026-12-20",
      successEvidence: "Zero phone checks during Block 1",
      reviewDate: "2026-12-20",
    });

    const acc = await getAccountabilityState(userId);
    expect(acc.missed).toHaveLength(1);
    expect(acc.actions).toHaveLength(1);
    expect(acc.patterns[0]).toEqual({ reasonCategory: "distraction", occurrences: 1 });

    await saveStructuredReview({
      userId,
      periodType: "weekly",
      periodKey: "2026-W51",
      answersJson: { results: "Shipped Phase 7", correction: "Keep phone away" },
      summaryNote: "Solid execution",
    });

    await getDb().insert(xpLedger).values({
      id: crypto.randomUUID(),
      userId,
      localDate: "2026-12-19",
      deltaXp: 150,
      sourceType: "daily_score",
      sourceId: null,
      note: "High execution day",
      createdAt: new Date(),
    });

    await getDb().insert(separateMeasurements).values({
      id: crypto.randomUUID(),
      userId,
      localDate: "2026-12-19",
      systemType: "outcomes",
      metricLabel: "Shipped module",
      metricValue: "1",
      createdAt: new Date(),
    });

    const state = await getReviewsAndAnalyticsState(userId, "Africa/Accra");
    expect(state.xp.totalXp).toBe(150);
    expect(state.xp.level).toBe(2);
    expect(state.xp.rank).toBe("Starter");
    expect(state.reviews).toHaveLength(1);
    expect(state.separateSystems.outcomes).toHaveLength(1);
  });
});
