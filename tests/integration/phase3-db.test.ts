import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { resetServerEnvCache } from "@/server/config/env";
import { closeDb, getDb } from "@/server/db";
import {
  activityEntries,
  auditEvents,
  correctionNotes,
  dailyRecords,
  jobRuns,
  measureAttributions,
  measures,
  pillars,
  scoreRevisions,
  scoreSnapshots,
  scoringConfigVersions,
  timeSegments,
  timerSessions,
  users,
} from "@/server/db/schema";
import {
  addCorrectionNote,
  addFixedCommitment,
  cancelTimer,
  ensureScoringConfigV1,
  finalizeDay,
  getDayExecutionSummary,
  getOrCreateDailyRecord,
  recordActivityWithAttributions,
  runCatchUpFinalization,
  startTimer,
  stopTimer,
  updateOrVoidActivity,
} from "@/server/modules/execution-service";
import { addCalendarDays, toLocalDateKey } from "@/domain/time/timezone";
import { hashPassword } from "@/server/security/password";

describe("MySQL 8.4 Phase 3 execution, timers, locking & scoring integration", () => {
  const testEmail = "phase3-test@personal-os.local";
  let userId = "";

  async function cleanup() {
    const db = getDb();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, testEmail));
    for (const u of existing) {
      await db.delete(correctionNotes).where(eq(correctionNotes.userId, u.id));
      await db.delete(scoreRevisions).where(eq(scoreRevisions.userId, u.id));
      await db.delete(scoreSnapshots).where(eq(scoreSnapshots.userId, u.id));
      await db.delete(timeSegments).where(eq(timeSegments.userId, u.id));
      await db.delete(timerSessions).where(eq(timerSessions.userId, u.id));
      await db.delete(measureAttributions).where(eq(measureAttributions.userId, u.id));
      await db.delete(activityEntries).where(eq(activityEntries.userId, u.id));
      await db.delete(dailyRecords).where(eq(dailyRecords.userId, u.id));
      await db.delete(measures).where(
        eq(measures.configVersionId, "__none__"),
      );
      const cfgs = await db
        .select({ id: scoringConfigVersions.id })
        .from(scoringConfigVersions)
        .where(eq(scoringConfigVersions.userId, u.id));
      for (const c of cfgs) {
        await db.delete(measures).where(eq(measures.configVersionId, c.id));
        await db.delete(pillars).where(eq(pillars.configVersionId, c.id));
      }
      await db.delete(scoringConfigVersions).where(eq(scoringConfigVersions.userId, u.id));
      await db.delete(auditEvents).where(eq(auditEvents.userId, u.id));
      await db.delete(jobRuns).where(eq(jobRuns.jobName, "midnight_finalize"));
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
      displayName: "Phase 3 Tester",
      passwordHash: await hashPassword("Phase3TestPass!"),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await cleanup();
    await closeDb();
  });

  it("seeds 30-page reading target in DB and rejects rest day_state at SQL CHECK constraint level", async () => {
    const { rules } = await ensureScoringConfigV1(userId);
    const pagesRule = rules.find((r) => r.slug === "pages_read")!;
    expect(pagesRule.dailyTarget).toBe("30.0000");

    const db = getDb();
    await expect(
      db.insert(dailyRecords).values({
        id: crypto.randomUUID(),
        userId,
        localDate: "2026-01-01",
        timezone: "Africa/Accra",
        dayState: "rest", // FORBIDDEN!
        plannedFocusUnits: 8,
        fixedCommitmentMinutes: 0,
        cyclePrepareDone: false,
        cycleBeginDone: false,
        cycleExecuteDone: false,
        cycleAccountDone: false,
        cycleCloseDone: false,
        finalizedAt: null,
        lockedAfter: "2026-01-08",
        version: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ).rejects.toThrow();
  });

  it("enforces single running timer, midnight splitting, and overlap rejection", async () => {
    const t1 = await startTimer({
      userId,
      title: "Midnight coding",
      definedOutput: "Complete unit tests",
      measureSlug: "coding_time",
      startedAtUtc: new Date("2026-12-18T23:40:00.000Z"),
    });

    await expect(
      startTimer({
        userId,
        title: "Second timer illegal",
        definedOutput: "Should fail",
        measureSlug: "workout_time",
      }),
    ).rejects.toMatchObject({ code: "TIMER_ALREADY_RUNNING" });

    const stopped = await stopTimer({
      userId,
      timerId: t1.id,
      stoppedAtUtc: new Date("2026-12-19T00:20:00.000Z"),
    });
    expect(stopped.segments).toHaveLength(2);
    expect(stopped.totalSeconds).toBe(2400);

    // Overlapping segment on 2026-12-19 MUST be rejected
    const tOverlap = await startTimer({
      userId,
      title: "Overlap test",
      definedOutput: "Should fail on stop",
      measureSlug: "engagement_time",
      startedAtUtc: new Date("2026-12-19T00:10:00.000Z"),
    });
    await expect(
      stopTimer({
        userId,
        timerId: tOverlap.id,
        stoppedAtUtc: new Date("2026-12-19T00:30:00.000Z"),
      }),
    ).rejects.toMatchObject({ code: "OVERLAPPING_DURATION" });

    // Clean up tOverlap running state so later tests start fresh
    await getDb()
      .update(timerSessions)
      .set({ status: "cancelled" })
      .where(eq(timerSessions.id, tOverlap.id));
  });

  it("handles idempotent catch-up, finalized edits inside 7d creating revision v2, and Day-8 lock + correction note", async () => {
    const todayKey = toLocalDateKey(new Date(), "Africa/Accra");
    const dayMinus2 = addCalendarDays(todayKey, -2);
    const dayMinus9 = addCalendarDays(todayKey, -9);

    await getOrCreateDailyRecord(userId, dayMinus2, "Africa/Accra");
    await getOrCreateDailyRecord(userId, dayMinus9, "Africa/Accra");

    const firstCatchup = await runCatchUpFinalization(userId, "Africa/Accra");
    expect(firstCatchup.finalizedDates).toContain(dayMinus2);
    expect(firstCatchup.finalizedDates).toContain(dayMinus9);

    const secondCatchup = await runCatchUpFinalization(userId, "Africa/Accra");
    expect(secondCatchup.finalizedDates).toHaveLength(0);

    // Finalized edit on dayMinus2 without reason MUST fail
    await expect(
      recordActivityWithAttributions({
        userId,
        localDate: dayMinus2,
        title: "Reading catch-up",
        definedOutput: "30 pages",
        source: "manual",
        durationMinutes: 90,
        attributions: [{ measureSlug: "pages_read", amount: 30 }],
      }),
    ).rejects.toMatchObject({ code: "EDIT_REASON_REQUIRED" });

    // With reason inside 7-day window -> creates immutable revision v2
    const edited = await recordActivityWithAttributions({
      userId,
      localDate: dayMinus2,
      title: "Reading catch-up",
      definedOutput: "30 pages",
      source: "manual",
      durationMinutes: 90,
      attributions: [{ measureSlug: "pages_read", amount: 30 }],
      editReason: "Logged offline notebook pages honestly",
    });
    expect(edited.score.totalScore).toBe("20.0000");

    const summary = await getDayExecutionSummary(userId, dayMinus2, "Africa/Accra");
    expect(summary.revisions).toHaveLength(2);
    expect(summary.revisions[0]!.revisionNumber).toBe(2);
    expect(summary.revisions[0]!.totalScore).toBe("20.0000");
    expect(summary.revisions[1]!.revisionNumber).toBe(1);

    // Day-8+ edit MUST be locked (423 RECORD_LOCKED)
    await expect(
      recordActivityWithAttributions({
        userId,
        localDate: dayMinus9,
        title: "Backdate attempt",
        definedOutput: "Should reject",
        source: "manual",
        durationMinutes: 30,
        attributions: [{ measureSlug: "workout_time", amount: 30 }],
        editReason: "Trying to alter locked history",
      }),
    ).rejects.toMatchObject({ status: 423, code: "RECORD_LOCKED" });

    // Immutable correction note attaches cleanly without changing score
    await addCorrectionNote({
      userId,
      localDate: dayMinus9,
      noteText: "Discovered receipt showing 30-min workout occurred; keeping original score locked.",
      affectedMeasureSlug: "workout_time",
      claimedActualValue: 30,
    });
    const lockedSummary = await getDayExecutionSummary(userId, dayMinus9, "Africa/Accra");
    expect(lockedSummary.correctionNotes).toHaveLength(1);
    expect(lockedSummary.revisions[0]!.totalScore).toBe("0.0000");

    // Re-finalizing is a safe idempotent no-op
    const refinal = await finalizeDay(userId, dayMinus2, "Africa/Accra", "retry");
    expect(refinal.alreadyFinalized).toBe(true);

    // Voiding activity inside 7-day window creates revision v3 and restores 0.0000 while keeping v1/v2
    const voided = await updateOrVoidActivity({
      userId,
      activityId: edited.activityId,
      expectedVersion: 1,
      isVoided: true,
      voidReason: "Entered wrong date by mistake",
    });
    expect(voided.score.totalScore).toBe("0.0000");

    const afterVoid = await getDayExecutionSummary(userId, dayMinus2, "Africa/Accra");
    expect(afterVoid.revisions).toHaveLength(3);
    expect(afterVoid.revisions[0]!.revisionNumber).toBe(3);

    // Fixed commitment on Day-9 locked date MUST reject with 423 RECORD_LOCKED
    await expect(
      addFixedCommitment({
        userId,
        localDate: dayMinus9,
        title: "Locked day commitment",
        category: "class",
        startTime: "09:00",
        endTime: "10:00",
        durationMinutes: 60,
      }),
    ).rejects.toMatchObject({ status: 423, code: "RECORD_LOCKED" });
  });

  it("keeps unrecorded past dates as unrecorded on read and allows discarding accidental timer", async () => {
    const todayKey = toLocalDateKey(new Date(), "Africa/Accra");
    const dayMinus5 = addCalendarDays(todayKey, -5);

    // Reading an unrecorded past date must NOT insert an 'open' row or trigger auto-zero finalization
    const unrec = await getDayExecutionSummary(userId, dayMinus5, "Africa/Accra");
    expect(unrec.day.dayState).toBe("unrecorded");
    const catchup = await runCatchUpFinalization(userId, "Africa/Accra");
    expect(catchup.finalizedDates).not.toContain(dayMinus5);

    // Accidental timer start -> cancel -> fresh timer starts cleanly
    const accidental = await startTimer({
      userId,
      title: "Accidental click",
      definedOutput: "Discard me",
      measureSlug: "coding_time",
    });
    const canceled = await cancelTimer({ userId, timerId: accidental.id });
    expect(canceled.cancelled).toBe(true);

    const cleanTimer = await startTimer({
      userId,
      title: "Real session",
      definedOutput: "Finish endpoint",
      measureSlug: "coding_time",
    });
    await cancelTimer({ userId, timerId: cleanTimer.id });
  });
});
