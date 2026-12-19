import crypto from "node:crypto";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  correctiveActions,
  dailyRecords,
  distractionLogs,
  missedCommitments,
  reviews,
  scoreRevisions,
  scoreSnapshots,
  separateMeasurements,
  xpLedger,
} from "@/server/db/schema";
import { computeXpProgress } from "@/domain/xp/ranks";
import {
  buildHeatmapSeries,
  computeQualifyingStreaks,
  computeRecordedMovingAverage,
  type DayAnalyticsState,
} from "@/domain/analytics/metrics";
import { addCalendarDays, DEFAULT_TIMEZONE, toLocalDateKey } from "@/domain/time/timezone";

export async function getAccountabilityState(userId: string) {
  const db = getDb();
  const [missed, actions, distractions] = await Promise.all([
    db
      .select()
      .from(missedCommitments)
      .where(eq(missedCommitments.userId, userId))
      .orderBy(desc(missedCommitments.localDate))
      .limit(50),
    db
      .select()
      .from(correctiveActions)
      .where(eq(correctiveActions.userId, userId))
      .orderBy(asc(correctiveActions.dueDate)),
    db
      .select()
      .from(distractionLogs)
      .where(eq(distractionLogs.userId, userId))
      .orderBy(desc(distractionLogs.localDate))
      .limit(50),
  ]);

  const reasonCounts = new Map<string, number>();
  for (const m of missed) {
    reasonCounts.set(m.reasonCategory, (reasonCounts.get(m.reasonCategory) ?? 0) + 1);
  }
  const patterns = Array.from(reasonCounts.entries())
    .map(([reasonCategory, occurrences]) => ({ reasonCategory, occurrences }))
    .sort((a, b) => b.occurrences - a.occurrences);

  return { missed, actions, distractions, patterns };
}

export async function logMissedCommitmentWithAction(params: {
  userId: string;
  localDate: string;
  plannedDescription: string;
  actualDescription: string;
  reasonCategory: string;
  writtenExplanation: string;
  underlyingCause: string;
  isAvoidable: boolean;
  correctiveActionText: string;
  dueDate: string;
  successEvidence: string;
  reviewDate: string;
}) {
  const db = getDb();
  const missedId = crypto.randomUUID();
  const actionId = crypto.randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(missedCommitments).values({
      id: missedId,
      userId: params.userId,
      localDate: params.localDate,
      plannedDescription: params.plannedDescription.trim(),
      actualDescription: params.actualDescription.trim(),
      reasonCategory: params.reasonCategory,
      writtenExplanation: params.writtenExplanation.trim(),
      underlyingCause: params.underlyingCause.trim(),
      isAvoidable: params.isAvoidable,
      createdAt: now,
    });

    await tx.insert(correctiveActions).values({
      id: actionId,
      userId: params.userId,
      missedCommitmentId: missedId,
      patternKey: params.reasonCategory,
      actionText: params.correctiveActionText.trim(),
      dueDate: params.dueDate,
      successEvidence: params.successEvidence.trim(),
      reviewDate: params.reviewDate,
      status: "open",
      recurrenceCount: 1,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  });

  return { missedId, actionId };
}

export async function getReviewsAndAnalyticsState(
  userId: string,
  timeZone: string = DEFAULT_TIMEZONE,
) {
  const db = getDb();
  const todayKey = toLocalDateKey(new Date(), timeZone);
  const startWindow = addCalendarDays(todayKey, -29);

  const [dayRows, snapRows, xpSumRows, sepRows, reviewRows] = await Promise.all([
    db
      .select()
      .from(dailyRecords)
      .where(and(eq(dailyRecords.userId, userId), gte(dailyRecords.localDate, startWindow)))
      .orderBy(asc(dailyRecords.localDate)),
    db
      .select({
        localDate: scoreSnapshots.localDate,
        totalScore: scoreRevisions.totalScore,
      })
      .from(scoreSnapshots)
      .innerJoin(
        scoreRevisions,
        and(eq(scoreRevisions.snapshotId, scoreSnapshots.id), eq(scoreRevisions.isCurrent, true)),
      )
      .where(and(eq(scoreSnapshots.userId, userId), gte(scoreSnapshots.localDate, startWindow))),
    db
      .select({ total: sql<number>`COALESCE(SUM(${xpLedger.deltaXp}), 0)` })
      .from(xpLedger)
      .where(eq(xpLedger.userId, userId)),
    db
      .select()
      .from(separateMeasurements)
      .where(eq(separateMeasurements.userId, userId))
      .orderBy(desc(separateMeasurements.localDate))
      .limit(40),
    db
      .select()
      .from(reviews)
      .where(eq(reviews.userId, userId))
      .orderBy(desc(reviews.completedAt))
      .limit(30),
  ]);

  const scoreByDate = new Map(snapRows.map((s) => [s.localDate, Number(s.totalScore)]));
  const heatmap = buildHeatmapSeries(
    todayKey,
    30,
    dayRows.map((d) => ({
      localDate: d.localDate,
      dayState: d.dayState as DayAnalyticsState,
      totalScore: scoreByDate.get(d.localDate) ?? (d.dayState === "finalized" ? 0 : null),
    })),
  );

  const xp = computeXpProgress(Number(xpSumRows[0]?.total ?? 0));
  const movingAvg7 = computeRecordedMovingAverage(heatmap, 7);
  const movingAvg30 = computeRecordedMovingAverage(heatmap, 30);
  const streaks = computeQualifyingStreaks(heatmap, 50);

  return {
    todayKey,
    xp,
    analytics: {
      movingAvg7,
      movingAvg30,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak,
      heatmap,
    },
    separateSystems: {
      outcomes: sepRows.filter((s) => s.systemType === "outcomes"),
      behaviour: sepRows.filter((s) => s.systemType === "behaviour"),
      quality: sepRows.filter((s) => s.systemType === "quality"),
      reflections: sepRows.filter((s) => s.systemType === "reflections"),
    },
    reviews: reviewRows,
  };
}

export async function saveStructuredReview(params: {
  userId: string;
  periodType: "daily" | "weekly" | "monthly" | "quarterly" | "annual";
  periodKey: string;
  answersJson: Record<string, string>;
  summaryNote?: string | null;
}) {
  const db = getDb();
  const now = new Date();
  const [existing] = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(
      and(
        eq(reviews.userId, params.userId),
        eq(reviews.periodType, params.periodType),
        eq(reviews.periodKey, params.periodKey),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(reviews)
      .set({
        answersJson: params.answersJson,
        summaryNote: params.summaryNote?.trim() || null,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(reviews.id, existing.id));
    return { id: existing.id };
  }

  const id = crypto.randomUUID();
  await db.insert(reviews).values({
    id,
    userId: params.userId,
    periodType: params.periodType,
    periodKey: params.periodKey,
    answersJson: params.answersJson,
    summaryNote: params.summaryNote?.trim() || null,
    completedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return { id };
}
