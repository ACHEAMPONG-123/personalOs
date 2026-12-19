import crypto from "node:crypto";
import { and, asc, desc, eq, lt } from "drizzle-orm";
import Decimal from "decimal.js";
import { getDb } from "@/server/db";
import {
  activityEntries,
  correctionNotes,
  dailyRecords,
  fixedCommitments,
  jobRuns,
  measureAttributions,
  measures,
  pillars,
  scoreRevisions,
  scoreSnapshots,
  scoringConfigVersions,
  timeSegments,
  timerSessions,
} from "@/server/db/schema";
import { recordAuditEvent } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  DAILY_FOCUS_STANDARD_MINUTES,
  DAILY_FOCUS_STANDARD_UNITS,
  DEFAULT_MEASURES_V1,
  DEFAULT_PILLARS_V1,
  DURATION_MEASURE_SLUGS,
  SEVEN_SCHEDULED_BLOCKS,
} from "@/domain/scoring/config";
import {
  calculateDailyScore,
  computeLockedAfterDate,
  isRecordLocked,
  type DailyScoreCalculation,
  type MeasureRule,
} from "@/domain/scoring/engine";
import {
  findOverlappingDurationIntervals,
  splitIntervalAcrossLocalDays,
} from "@/domain/time/timers";
import { DEFAULT_TIMEZONE, toLocalDateKey } from "@/domain/time/timezone";

/**
 * Idempotently seeds Scoring Configuration v1 (6 pillars, 12 measures, 30-page reading target)
 * for an owner. Never alters an already-existing configuration version.
 * Time complexity: O(1) (fixed 6 pillars + 12 measures). Space complexity: O(1).
 */
export async function ensureScoringConfigV1(
  userId: string,
  timeZone: string = DEFAULT_TIMEZONE,
): Promise<{ configVersionId: string; rules: MeasureRule[] }> {
  const db = getDb();

  const [existing] = await db
    .select()
    .from(scoringConfigVersions)
    .where(and(eq(scoringConfigVersions.userId, userId), eq(scoringConfigVersions.isCurrent, true)))
    .limit(1);

  if (existing) {
    const ruleRows = await loadMeasureRules(existing.id);
    return { configVersionId: existing.id, rules: ruleRows };
  }

  const configVersionId = crypto.randomUUID();
  const now = new Date();
  const effectiveFrom = toLocalDateKey(now, timeZone);

  await db.transaction(async (tx) => {
    await tx.insert(scoringConfigVersions).values({
      id: configVersionId,
      userId,
      versionNumber: 1,
      isCurrent: true,
      label: "Personal OS v1.1 (30-page target)",
      effectiveFrom,
      notes: "Six pillars, twelve measures, total weight 100. Reading target 30 pages/day; Spiritual 15 pts practice-only.",
      createdAt: now,
    });

    const pillarIdMap = new Map<string, string>();
    for (const p of DEFAULT_PILLARS_V1) {
      const pid = crypto.randomUUID();
      pillarIdMap.set(p.slug, pid);
      await tx.insert(pillars).values({
        id: pid,
        configVersionId,
        slug: p.slug,
        name: p.name,
        weight: p.weight,
        isPracticeOnly: p.isPracticeOnly,
        sortOrder: p.sortOrder,
      });
    }

    for (const m of DEFAULT_MEASURES_V1) {
      await tx.insert(measures).values({
        id: crypto.randomUUID(),
        configVersionId,
        pillarId: pillarIdMap.get(m.pillarSlug)!,
        slug: m.slug,
        name: m.name,
        dailyTarget: m.dailyTarget,
        unit: m.unit,
        weight: m.weight,
        isDuration: m.isDuration,
        completionCriteria: m.completionCriteria,
        sortOrder: m.sortOrder,
      });
    }
  });

  const ruleRows = await loadMeasureRules(configVersionId);
  return { configVersionId, rules: ruleRows };
}

async function loadMeasureRules(configVersionId: string): Promise<MeasureRule[]> {
  const db = getDb();
  const [pRows, mRows] = await Promise.all([
    db.select().from(pillars).where(eq(pillars.configVersionId, configVersionId)),
    db
      .select()
      .from(measures)
      .where(eq(measures.configVersionId, configVersionId))
      .orderBy(asc(measures.sortOrder)),
  ]);
  const pillarSlugMap = new Map(pRows.map((p) => [p.id, p.slug]));
  return mRows.map((m) => ({
    slug: m.slug,
    pillarSlug: pillarSlugMap.get(m.pillarId) ?? "unknown",
    name: m.name,
    dailyTarget: String(m.dailyTarget),
    weight: String(m.weight),
    unit: m.unit,
    isDuration: m.isDuration,
  }));
}

/**
 * Fetches or creates a daily_records row for (userId, localDate).
 * No rest-day state exists — all 7 calendar days are active operating days.
 * Allows specifying initialDayState ('open' or 'unrecorded') so past unrecorded days
 * are never accidentally treated as 'open' and auto-finalized to 0.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function getOrCreateDailyRecord(
  userId: string,
  localDate: string,
  timeZone: string = DEFAULT_TIMEZONE,
  initialDayState: "open" | "unrecorded" = "open",
) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(dailyRecords)
    .where(and(eq(dailyRecords.userId, userId), eq(dailyRecords.localDate, localDate)))
    .limit(1);
  if (existing) return existing;

  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(dailyRecords).values({
    id,
    userId,
    localDate,
    timezone: timeZone,
    dayState: initialDayState,
    plannedFocusUnits: DAILY_FOCUS_STANDARD_UNITS,
    fixedCommitmentMinutes: 0,
    cyclePrepareDone: false,
    cycleBeginDone: false,
    cycleExecuteDone: false,
    cycleAccountDone: false,
    cycleCloseDone: false,
    finalizedAt: null,
    lockedAfter: computeLockedAfterDate(localDate),
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  const [created] = await db
    .select()
    .from(dailyRecords)
    .where(eq(dailyRecords.id, id))
    .limit(1);
  return created!;
}

/**
 * Computes and persists an immutable score revision for a daily record inside a transaction.
 * Preserves exact config_version_id and single is_current=true revision invariant.
 * Time complexity: O(a + m). Space complexity: O(m).
 */
export async function recalculateAndSaveRevision(params: {
  userId: string;
  dailyRecordId: string;
  localDate: string;
  configVersionId: string;
  rules: readonly MeasureRule[];
  triggerReason: string;
  editReason?: string | null;
}): Promise<{ revisionId: string; revisionNumber: number; score: DailyScoreCalculation }> {
  const db = getDb();

  const activeRows = await db
    .select({
      measureSlug: measureAttributions.measureSlug,
      amount: measureAttributions.amount,
      isVoided: activityEntries.isVoided,
    })
    .from(measureAttributions)
    .innerJoin(activityEntries, eq(measureAttributions.activityEntryId, activityEntries.id))
    .where(
      and(
        eq(measureAttributions.userId, params.userId),
        eq(measureAttributions.dailyRecordId, params.dailyRecordId),
        eq(activityEntries.isVoided, false),
      ),
    );

  const score = calculateDailyScore(
    params.rules,
    activeRows.map((r) => ({ measureSlug: r.measureSlug, amount: String(r.amount) })),
  );

  const now = new Date();
  let revisionId = "";
  let revisionNumber = 1;

  await db.transaction(async (tx) => {
    const [existingSnap] = await tx
      .select()
      .from(scoreSnapshots)
      .where(eq(scoreSnapshots.dailyRecordId, params.dailyRecordId))
      .limit(1);

    let snapshotId = existingSnap?.id;
    if (!snapshotId) {
      snapshotId = crypto.randomUUID();
      await tx.insert(scoreSnapshots).values({
        id: snapshotId,
        userId: params.userId,
        dailyRecordId: params.dailyRecordId,
        localDate: params.localDate,
        createdAt: now,
      });
    }

    const [latestRev] = await tx
      .select({ revisionNumber: scoreRevisions.revisionNumber })
      .from(scoreRevisions)
      .where(eq(scoreRevisions.snapshotId, snapshotId))
      .orderBy(desc(scoreRevisions.revisionNumber))
      .limit(1);

    revisionNumber = (latestRev?.revisionNumber ?? 0) + 1;
    revisionId = crypto.randomUUID();

    if (latestRev) {
      await tx
        .update(scoreRevisions)
        .set({ isCurrent: false })
        .where(
          and(eq(scoreRevisions.snapshotId, snapshotId), eq(scoreRevisions.isCurrent, true)),
        );
    }

    await tx.insert(scoreRevisions).values({
      id: revisionId,
      userId: params.userId,
      snapshotId,
      revisionNumber,
      isCurrent: true,
      configVersionId: params.configVersionId,
      totalScore: score.totalScore,
      breakdownJson: score,
      triggerReason: params.triggerReason,
      editReason: params.editReason ?? null,
      createdAt: now,
    });
  });

  return { revisionId, revisionNumber, score };
}

/**
 * Loads the complete daily execution summary including live/finalized score breakdown,
 * 7 scheduled blocks (8 units), fixed commitments vs capacity, segments, timer, revisions & notes.
 * IMPORTANT: Viewing a past date (< todayKey) that has no DB record returns an 'unrecorded' view
 * WITHOUT creating an 'open' row (preserving DOC-02 §6.1: unrecorded !== finalized zero).
 * Time complexity: O(a + s + r). Space complexity: O(a + s + r).
 */
export async function getDayExecutionSummary(
  userId: string,
  localDate: string,
  timeZone: string = DEFAULT_TIMEZONE,
) {
  const db = getDb();
  const { configVersionId, rules } = await ensureScoringConfigV1(userId, timeZone);
  const todayKey = toLocalDateKey(new Date(), timeZone);
  const locked = isRecordLocked(localDate, todayKey);

  const [existingDay] = await db
    .select()
    .from(dailyRecords)
    .where(and(eq(dailyRecords.userId, userId), eq(dailyRecords.localDate, localDate)))
    .limit(1);

  const [activeTimerRows] = await Promise.all([
    db
      .select()
      .from(timerSessions)
      .where(and(eq(timerSessions.userId, userId), eq(timerSessions.status, "running")))
      .limit(1),
  ]);

  // Past missing dates stay strictly 'unrecorded' on read without creating DB rows
  if (!existingDay && localDate < todayKey) {
    const emptyScore = calculateDailyScore(rules, []);
    const now = new Date();
    return {
      day: {
        id: `unrecorded:${localDate}`,
        userId,
        localDate,
        timezone: timeZone,
        dayState: "unrecorded",
        plannedFocusUnits: DAILY_FOCUS_STANDARD_UNITS,
        fixedCommitmentMinutes: 0,
        cyclePrepareDone: false,
        cycleBeginDone: false,
        cycleExecuteDone: false,
        cycleAccountDone: false,
        cycleCloseDone: false,
        finalizedAt: null,
        lockedAfter: computeLockedAfterDate(localDate),
        version: 0,
        createdAt: now,
        updatedAt: now,
      },
      todayKey,
      locked,
      configVersionId,
      standardBlocks: SEVEN_SCHEDULED_BLOCKS,
      capacity: {
        standardTargetUnits: DAILY_FOCUS_STANDARD_UNITS,
        standardTargetMinutes: DAILY_FOCUS_STANDARD_MINUTES,
        fixedCommitmentMinutes: 0,
        remainingAvailableMinutes: DAILY_FOCUS_STANDARD_MINUTES,
        actualLoggedMinutes: 0,
      },
      score: emptyScore,
      activities: [],
      commitments: [],
      segments: [],
      activeTimer: activeTimerRows[0] ?? null,
      revisions: [],
      correctionNotes: [],
    };
  }

  const day = existingDay ?? (await getOrCreateDailyRecord(userId, localDate, timeZone, "open"));

  const [activities, attrs, commitments, segments, snapRows, notes] = await Promise.all([
    db
      .select()
      .from(activityEntries)
      .where(and(eq(activityEntries.dailyRecordId, day.id), eq(activityEntries.userId, userId)))
      .orderBy(asc(activityEntries.createdAt)),
    db
      .select()
      .from(measureAttributions)
      .where(
        and(eq(measureAttributions.dailyRecordId, day.id), eq(measureAttributions.userId, userId)),
      ),
    db
      .select()
      .from(fixedCommitments)
      .where(and(eq(fixedCommitments.dailyRecordId, day.id), eq(fixedCommitments.userId, userId)))
      .orderBy(asc(fixedCommitments.startTime)),
    db
      .select()
      .from(timeSegments)
      .where(and(eq(timeSegments.dailyRecordId, day.id), eq(timeSegments.userId, userId)))
      .orderBy(asc(timeSegments.startUtc)),
    db
      .select()
      .from(scoreSnapshots)
      .where(eq(scoreSnapshots.dailyRecordId, day.id))
      .limit(1),
    db
      .select()
      .from(correctionNotes)
      .where(and(eq(correctionNotes.dailyRecordId, day.id), eq(correctionNotes.userId, userId)))
      .orderBy(desc(correctionNotes.createdAt)),
  ]);

  const activeActivityIds = new Set(activities.filter((a) => !a.isVoided).map((a) => a.id));
  const activeAttrs = attrs.filter((at) => activeActivityIds.has(at.activityEntryId));
  const liveScore = calculateDailyScore(
    rules,
    activeAttrs.map((a) => ({ measureSlug: a.measureSlug, amount: String(a.amount) })),
  );

  let revisions: Array<{
    id: string;
    revisionNumber: number;
    isCurrent: boolean;
    configVersionId: string;
    totalScore: string;
    triggerReason: string;
    editReason: string | null;
    createdAt: string;
  }> = [];

  if (snapRows[0]) {
    const revRows = await db
      .select()
      .from(scoreRevisions)
      .where(eq(scoreRevisions.snapshotId, snapRows[0].id))
      .orderBy(desc(scoreRevisions.revisionNumber));
    revisions = revRows.map((r) => ({
      id: r.id,
      revisionNumber: r.revisionNumber,
      isCurrent: r.isCurrent,
      configVersionId: r.configVersionId,
      totalScore: String(r.totalScore),
      triggerReason: r.triggerReason,
      editReason: r.editReason,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  const fixedMins = commitments.reduce((sum, c) => sum + c.durationMinutes, 0);
  const actualDurationMinutes = activities
    .filter((a) => !a.isVoided)
    .reduce((sum, a) => sum.plus(new Decimal(String(a.durationMinutes))), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();

  return {
    day,
    todayKey,
    locked,
    configVersionId,
    standardBlocks: SEVEN_SCHEDULED_BLOCKS,
    capacity: {
      standardTargetUnits: DAILY_FOCUS_STANDARD_UNITS,
      standardTargetMinutes: DAILY_FOCUS_STANDARD_MINUTES,
      fixedCommitmentMinutes: fixedMins,
      remainingAvailableMinutes: Math.max(0, DAILY_FOCUS_STANDARD_MINUTES - fixedMins),
      actualLoggedMinutes: actualDurationMinutes,
    },
    score: liveScore,
    activities: activities.map((a) => ({
      ...a,
      durationMinutes: String(a.durationMinutes),
      attributions: attrs.filter((at) => at.activityEntryId === a.id),
    })),
    commitments,
    segments,
    activeTimer: activeTimerRows[0] ?? null,
    revisions,
    correctionNotes: notes,
  };
}

/**
 * Records a manual or timer-derived activity with explicit measure attributions.
 * Enforces:
 *  - Day 8+ hard lock (HTTP 423 LOCKED)
 *  - Mandatory editReason when modifying a finalized day inside the 7-day window
 *  - Automatic immutable score revision creation when editing a finalized day
 * Time complexity: O(k + m). Space complexity: O(m).
 */
export async function recordActivityWithAttributions(params: {
  userId: string;
  localDate: string;
  timeZone?: string;
  taskId?: string | null;
  scheduledBlockNumber?: number | null;
  title: string;
  definedOutput: string;
  actualOutput?: string | null;
  qualityStatus?: "pending" | "met" | "partial" | "missed";
  evidenceNote?: string | null;
  source: "manual" | "timer";
  durationMinutes: number;
  attributions: Array<{ measureSlug: string; amount: number }>;
  editReason?: string | null;
  ipAddress?: string | null;
}): Promise<{ activityId: string; score: DailyScoreCalculation }> {
  const tz = params.timeZone ?? DEFAULT_TIMEZONE;
  const todayKey = toLocalDateKey(new Date(), tz);

  if (isRecordLocked(params.localDate, todayKey)) {
    throw new DomainRuleError(
      423,
      "RECORD_LOCKED",
      `Records for ${params.localDate} are permanently locked after the 7-day editing window. Attach a correction note instead.`,
    );
  }

  const db = getDb();
  const { configVersionId, rules } = await ensureScoringConfigV1(params.userId, tz);
  const validSlugs = new Set(rules.map((r) => r.slug));
  for (const attr of params.attributions) {
    if (!validSlugs.has(attr.measureSlug)) {
      throw new DomainRuleError(422, "UNKNOWN_MEASURE", `Unknown measure slug: ${attr.measureSlug}`);
    }
    if (attr.amount < 0) {
      throw new DomainRuleError(422, "NEGATIVE_AMOUNT", "Negative measure amounts are forbidden.");
    }
  }

  const day = await getOrCreateDailyRecord(params.userId, params.localDate, tz, "open");
  if (day.dayState === "finalized" && (!params.editReason || params.editReason.trim().length < 5)) {
    throw new DomainRuleError(
      422,
      "EDIT_REASON_REQUIRED",
      "A written reason (min 5 characters) is required when editing a finalized day within the 7-day window.",
    );
  }

  const activityId = crypto.randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(activityEntries).values({
      id: activityId,
      userId: params.userId,
      dailyRecordId: day.id,
      taskId: params.taskId ?? null,
      scheduledBlockNumber: params.scheduledBlockNumber ?? null,
      title: params.title.trim(),
      definedOutput: params.definedOutput.trim(),
      actualOutput: params.actualOutput?.trim() || null,
      qualityStatus: params.qualityStatus ?? "pending",
      evidenceNote: params.evidenceNote?.trim() || null,
      source: params.source,
      durationMinutes: params.durationMinutes.toFixed(4),
      isVoided: false,
      voidReason: null,
      editReason: params.editReason?.trim() || null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    for (const attr of params.attributions) {
      await tx.insert(measureAttributions).values({
        id: crypto.randomUUID(),
        userId: params.userId,
        activityEntryId: activityId,
        dailyRecordId: day.id,
        measureSlug: attr.measureSlug,
        amount: attr.amount.toFixed(4),
        isExplicit: true,
        createdAt: now,
      });
    }
  });

  await recordAuditEvent({
    userId: params.userId,
    action: day.dayState === "finalized" ? "activity.create_post_finalize" : "activity.create",
    entityType: "activity_entry",
    entityId: activityId,
    reason: params.editReason ?? null,
    metadata: { localDate: params.localDate, source: params.source },
    ipAddress: params.ipAddress,
  });

  if (day.dayState === "finalized") {
    const rev = await recalculateAndSaveRevision({
      userId: params.userId,
      dailyRecordId: day.id,
      localDate: params.localDate,
      configVersionId,
      rules,
      triggerReason: "post_finalize_edit",
      editReason: params.editReason ?? null,
    });
    return { activityId, score: rev.score };
  }

  const summary = await getDayExecutionSummary(params.userId, params.localDate, tz);
  return { activityId, score: summary.score };
}

/**
 * Updates or soft-voids an existing activity entry within the 7-day editing window.
 * Enforces Day-8 lock, optimistic version check, mandatory editReason/voidReason,
 * and automatic immutable score revision + audit log when modifying finalized data.
 * Time complexity: O(a + m). Space complexity: O(m).
 */
export async function updateOrVoidActivity(params: {
  userId: string;
  activityId: string;
  expectedVersion: number;
  timeZone?: string;
  title?: string;
  actualOutput?: string | null;
  qualityStatus?: "pending" | "met" | "partial" | "missed";
  evidenceNote?: string | null;
  isVoided?: boolean;
  voidReason?: string | null;
  editReason?: string | null;
  ipAddress?: string | null;
}): Promise<{ id: string; version: number; score: DailyScoreCalculation }> {
  const db = getDb();
  const tz = params.timeZone ?? DEFAULT_TIMEZONE;

  const [existing] = await db
    .select()
    .from(activityEntries)
    .where(and(eq(activityEntries.id, params.activityId), eq(activityEntries.userId, params.userId)))
    .limit(1);
  if (!existing) throw new DomainRuleError(404, "ACTIVITY_NOT_FOUND", "Activity entry not found.");
  if (existing.version !== params.expectedVersion) {
    throw new DomainRuleError(409, "VERSION_CONFLICT", "Activity was modified elsewhere. Refresh and retry.");
  }

  const [day] = await db
    .select()
    .from(dailyRecords)
    .where(eq(dailyRecords.id, existing.dailyRecordId))
    .limit(1);
  if (!day) throw new DomainRuleError(404, "DAY_NOT_FOUND", "Daily record not found.");

  const todayKey = toLocalDateKey(new Date(), tz);
  if (isRecordLocked(day.localDate, todayKey)) {
    throw new DomainRuleError(
      423,
      "RECORD_LOCKED",
      `Records for ${day.localDate} are permanently locked after the 7-day editing window.`,
    );
  }

  const reasonText = (params.isVoided ? params.voidReason : params.editReason)?.trim() ?? "";
  if ((day.dayState === "finalized" || params.isVoided) && reasonText.length < 5) {
    throw new DomainRuleError(
      422,
      "EDIT_REASON_REQUIRED",
      "A written reason (min 5 characters) is required when voiding an activity or editing a finalized day.",
    );
  }

  const nextVersion = existing.version + 1;
  const now = new Date();
  await db
    .update(activityEntries)
    .set({
      title: params.title !== undefined ? params.title.trim() : existing.title,
      actualOutput: params.actualOutput !== undefined ? params.actualOutput : existing.actualOutput,
      qualityStatus: params.qualityStatus ?? existing.qualityStatus,
      evidenceNote: params.evidenceNote !== undefined ? params.evidenceNote : existing.evidenceNote,
      isVoided: params.isVoided !== undefined ? params.isVoided : existing.isVoided,
      voidReason: params.isVoided ? reasonText : existing.voidReason,
      editReason: reasonText || existing.editReason,
      version: nextVersion,
      updatedAt: now,
    })
    .where(and(eq(activityEntries.id, existing.id), eq(activityEntries.userId, params.userId)));

  await recordAuditEvent({
    userId: params.userId,
    action: params.isVoided ? "activity.void" : "activity.update",
    entityType: "activity_entry",
    entityId: existing.id,
    reason: reasonText || null,
    metadata: { localDate: day.localDate, previousVersion: existing.version, nextVersion },
    ipAddress: params.ipAddress,
  });

  const { configVersionId, rules } = await ensureScoringConfigV1(params.userId, tz);
  if (day.dayState === "finalized") {
    const rev = await recalculateAndSaveRevision({
      userId: params.userId,
      dailyRecordId: day.id,
      localDate: day.localDate,
      configVersionId,
      rules,
      triggerReason: params.isVoided ? "activity_voided_post_finalize" : "post_finalize_edit",
      editReason: reasonText,
    });
    return { id: existing.id, version: nextVersion, score: rev.score };
  }

  const summary = await getDayExecutionSummary(params.userId, day.localDate, tz);
  return { id: existing.id, version: nextVersion, score: summary.score };
}

/**
 * Starts the single permitted active timer. DB generated-column UNIQUE key guarantees
 * no race condition can ever start two concurrent timers.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function startTimer(params: {
  userId: string;
  timeZone?: string;
  taskId?: string | null;
  scheduledBlockNumber?: number | null;
  title: string;
  definedOutput: string;
  measureSlug?: string | null;
  startedAtUtc?: Date;
}) {
  const db = getDb();
  const tz = params.timeZone ?? DEFAULT_TIMEZONE;
  const id = crypto.randomUUID();
  const now = params.startedAtUtc ?? new Date();

  try {
    await db.insert(timerSessions).values({
      id,
      userId: params.userId,
      taskId: params.taskId ?? null,
      scheduledBlockNumber: params.scheduledBlockNumber ?? null,
      title: params.title.trim(),
      definedOutput: params.definedOutput.trim(),
      measureSlug: params.measureSlug ?? null,
      status: "running",
      startedAtUtc: now,
      stoppedAtUtc: null,
      timezoneAtStart: tz,
      totalSeconds: null,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err: unknown) {
    const code = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "ER_DUP_ENTRY") {
      throw new DomainRuleError(
        409,
        "TIMER_ALREADY_RUNNING",
        "Only one focus timer may run at a time. Stop the active timer first.",
      );
    }
    throw err;
  }

  return { id, startedAtUtc: now.toISOString() };
}

/**
 * Cancels an accidentally started timer without logging time or modifying scores.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function cancelTimer(params: { userId: string; timerId: string }) {
  const db = getDb();
  const [timer] = await db
    .select()
    .from(timerSessions)
    .where(and(eq(timerSessions.id, params.timerId), eq(timerSessions.userId, params.userId)))
    .limit(1);

  if (!timer) throw new DomainRuleError(404, "TIMER_NOT_FOUND", "Timer session not found.");
  if (timer.status !== "running") {
    throw new DomainRuleError(409, "TIMER_NOT_RUNNING", "Timer session is not running.");
  }

  await db
    .update(timerSessions)
    .set({ status: "cancelled", stoppedAtUtc: new Date(), totalSeconds: 0, updatedAt: new Date() })
    .where(eq(timerSessions.id, timer.id));

  await recordAuditEvent({
    userId: params.userId,
    action: "timer.cancel",
    entityType: "timer_session",
    entityId: timer.id,
  });

  return { timerId: timer.id, cancelled: true };
}

/**
 * Stops the active timer, splits elapsed time across local midnight boundaries
 * in the configured IANA timezone, rejects overlapping duration intervals,
 * creates date-specific time_segments + activity_entries, and updates finalized
 * snapshot revisions cleanly for any affected finalized day within the 7-day window.
 * Time complexity: O(d + k log k) where d = days crossed, k = existing segments on those days.
 * Space complexity: O(d + k).
 */
export async function stopTimer(params: {
  userId: string;
  timerId: string;
  stoppedAtUtc?: Date;
  actualOutput?: string | null;
  qualityStatus?: "pending" | "met" | "partial" | "missed";
  evidenceNote?: string | null;
}) {
  const db = getDb();
  const [timer] = await db
    .select()
    .from(timerSessions)
    .where(and(eq(timerSessions.id, params.timerId), eq(timerSessions.userId, params.userId)))
    .limit(1);

  if (!timer) throw new DomainRuleError(404, "TIMER_NOT_FOUND", "Timer session not found.");
  if (timer.status !== "running") {
    throw new DomainRuleError(409, "TIMER_NOT_RUNNING", "Timer session is already stopped.");
  }

  const endUtc = params.stoppedAtUtc ?? new Date();
  const tz = timer.timezoneAtStart || DEFAULT_TIMEZONE;
  const todayKey = toLocalDateKey(endUtc, tz);
  const splitSegments = splitIntervalAcrossLocalDays(timer.startedAtUtc, endUtc, tz);
  const totalSeconds = splitSegments.reduce((sum, s) => sum + s.durationSeconds, 0);

  for (const seg of splitSegments) {
    if (seg.durationSeconds === 0) continue;
    const existing = await db
      .select({
        id: timeSegments.id,
        startUtc: timeSegments.startUtc,
        endUtc: timeSegments.endUtc,
        measureSlug: timeSegments.measureSlug,
      })
      .from(timeSegments)
      .where(and(eq(timeSegments.userId, params.userId), eq(timeSegments.localDate, seg.localDate)));

    const overlaps = findOverlappingDurationIntervals([
      ...existing,
      { id: "new-segment", startUtc: seg.startUtc, endUtc: seg.endUtc, measureSlug: timer.measureSlug },
    ]);
    if (overlaps.length > 0 && timer.measureSlug && DURATION_MEASURE_SLUGS.has(timer.measureSlug)) {
      throw new DomainRuleError(
        409,
        "OVERLAPPING_DURATION",
        `Timer interval on ${seg.localDate} overlaps an existing logged segment. Elapsed time cannot be double-credited.`,
      );
    }
  }

  const now = new Date();
  const createdSegmentIds: string[] = [];
  const { configVersionId, rules } = await ensureScoringConfigV1(params.userId, tz);

  for (const seg of splitSegments) {
    const locked = isRecordLocked(seg.localDate, todayKey);
    const day = await getOrCreateDailyRecord(
      params.userId,
      seg.localDate,
      tz,
      locked ? "unrecorded" : "open",
    );
    const activityId = crypto.randomUUID();
    const minutes = new Decimal(seg.durationSeconds).div(60).toDecimalPlaces(4);

    if (locked) {
      // Never mutate historical scores past 7 days; attach a correction note instead
      await db.insert(correctionNotes).values({
        id: crypto.randomUUID(),
        userId: params.userId,
        dailyRecordId: day.id,
        noteText: `Stopped long-running timer (${timer.title}) spanning locked date ${seg.localDate} (${minutes.toFixed(1)}m). Score preserved immutable.`,
        affectedMeasureSlug: timer.measureSlug,
        claimedActualValue: minutes.toFixed(4),
        evidenceNote: params.evidenceNote?.trim() || null,
        createdAt: now,
      });
      continue;
    }

    await db.transaction(async (tx) => {
      await tx.insert(activityEntries).values({
        id: activityId,
        userId: params.userId,
        dailyRecordId: day.id,
        taskId: timer.taskId,
        scheduledBlockNumber: timer.scheduledBlockNumber,
        title: timer.title,
        definedOutput: timer.definedOutput,
        actualOutput: params.actualOutput?.trim() || null,
        qualityStatus: params.qualityStatus ?? "pending",
        evidenceNote: params.evidenceNote?.trim() || null,
        source: "timer",
        durationMinutes: minutes.toFixed(4),
        isVoided: false,
        voidReason: null,
        editReason: day.dayState === "finalized" ? "Timer session crossing finalized day" : null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      if (timer.measureSlug && DURATION_MEASURE_SLUGS.has(timer.measureSlug) && minutes.gt(0)) {
        await tx.insert(measureAttributions).values({
          id: crypto.randomUUID(),
          userId: params.userId,
          activityEntryId: activityId,
          dailyRecordId: day.id,
          measureSlug: timer.measureSlug,
          amount: minutes.toFixed(4),
          isExplicit: true,
          createdAt: now,
        });
      }

      const segId = crypto.randomUUID();
      createdSegmentIds.push(segId);
      await tx.insert(timeSegments).values({
        id: segId,
        userId: params.userId,
        timerSessionId: timer.id,
        dailyRecordId: day.id,
        activityEntryId: activityId,
        localDate: seg.localDate,
        startUtc: seg.startUtc,
        endUtc: seg.endUtc,
        durationSeconds: seg.durationSeconds,
        measureSlug: timer.measureSlug,
        createdAt: now,
      });
    });

    if (day.dayState === "finalized") {
      await recalculateAndSaveRevision({
        userId: params.userId,
        dailyRecordId: day.id,
        localDate: seg.localDate,
        configVersionId,
        rules,
        triggerReason: "timer_stop_post_finalize",
        editReason: "Timer session completed across already-finalized day",
      });
    }
  }

  await db
    .update(timerSessions)
    .set({
      status: "stopped",
      stoppedAtUtc: endUtc,
      totalSeconds,
      updatedAt: now,
    })
    .where(eq(timerSessions.id, timer.id));

  return {
    timerId: timer.id,
    totalSeconds,
    segments: splitSegments,
    createdSegmentIds,
  };
}

/**
 * Adds a fixed commitment (class, exam, worship, family, etc.) without lowering the 8-unit standard.
 * Enforces the 7-day editing lock.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function addFixedCommitment(params: {
  userId: string;
  localDate: string;
  timeZone?: string;
  title: string;
  category: "class" | "exam" | "leadership" | "family" | "worship" | "health" | "travel" | "other";
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notes?: string | null;
}) {
  const tz = params.timeZone ?? DEFAULT_TIMEZONE;
  const todayKey = toLocalDateKey(new Date(), tz);
  if (isRecordLocked(params.localDate, todayKey)) {
    throw new DomainRuleError(
      423,
      "RECORD_LOCKED",
      `Records for ${params.localDate} are permanently locked after the 7-day editing window.`,
    );
  }

  const db = getDb();
  const day = await getOrCreateDailyRecord(params.userId, params.localDate, tz, "open");
  const id = crypto.randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(fixedCommitments).values({
      id,
      userId: params.userId,
      dailyRecordId: day.id,
      title: params.title.trim(),
      category: params.category,
      startTime: params.startTime,
      endTime: params.endTime,
      durationMinutes: params.durationMinutes,
      notes: params.notes?.trim() || null,
      createdAt: now,
    });
    await tx
      .update(dailyRecords)
      .set({
        fixedCommitmentMinutes: day.fixedCommitmentMinutes + params.durationMinutes,
        updatedAt: now,
      })
      .where(eq(dailyRecords.id, day.id));
  });

  return { id };
}

/**
 * Idempotently finalizes a calendar day, storing an immutable score snapshot/revision.
 * Re-running on an already-finalized day is a safe no-op returning existing state.
 * Time complexity: O(a + m). Space complexity: O(m).
 */
export async function finalizeDay(
  userId: string,
  localDate: string,
  timeZone: string = DEFAULT_TIMEZONE,
  triggerReason: string = "manual_close",
): Promise<{ alreadyFinalized: boolean; totalScore: string | null }> {
  const db = getDb();
  const day = await getOrCreateDailyRecord(userId, localDate, timeZone, "open");

  if (day.dayState === "finalized") {
    const [snap] = await db
      .select()
      .from(scoreSnapshots)
      .where(eq(scoreSnapshots.dailyRecordId, day.id))
      .limit(1);
    if (snap) {
      const [rev] = await db
        .select({ totalScore: scoreRevisions.totalScore })
        .from(scoreRevisions)
        .where(and(eq(scoreRevisions.snapshotId, snap.id), eq(scoreRevisions.isCurrent, true)))
        .limit(1);
      return { alreadyFinalized: true, totalScore: rev ? String(rev.totalScore) : null };
    }
    return { alreadyFinalized: true, totalScore: null };
  }

  const { configVersionId, rules } = await ensureScoringConfigV1(userId, timeZone);
  const rev = await recalculateAndSaveRevision({
    userId,
    dailyRecordId: day.id,
    localDate,
    configVersionId,
    rules,
    triggerReason,
  });

  const now = new Date();
  await db
    .update(dailyRecords)
    .set({
      dayState: "finalized",
      finalizedAt: now,
      cycleCloseDone: true,
      version: day.version + 1,
      updatedAt: now,
    })
    .where(eq(dailyRecords.id, day.id));

  await recordAuditEvent({
    userId,
    action: "day.finalize",
    entityType: "daily_record",
    entityId: day.id,
    metadata: { localDate, triggerReason, totalScore: rev.score.totalScore },
  });

  return { alreadyFinalized: false, totalScore: rev.score.totalScore };
}

/**
 * Idempotent catch-up finalizer for any `open` days strictly before todayKey (e.g., after laptop shutdown).
 * Records execution inside `job_runs` with unique idempotency key per (job, user:date).
 * Never touches `unrecorded` dates (missing data stays missing, not zero).
 * Time complexity: O(d * (a + m)). Space complexity: O(d).
 */
export async function runCatchUpFinalization(
  userId: string,
  timeZone: string = DEFAULT_TIMEZONE,
): Promise<{ finalizedDates: string[] }> {
  const db = getDb();
  const todayKey = toLocalDateKey(new Date(), timeZone);
  const openPastDays = await db
    .select({ localDate: dailyRecords.localDate })
    .from(dailyRecords)
    .where(
      and(
        eq(dailyRecords.userId, userId),
        eq(dailyRecords.dayState, "open"),
        lt(dailyRecords.localDate, todayKey),
      ),
    )
    .orderBy(asc(dailyRecords.localDate));

  const finalizedDates: string[] = [];
  for (const row of openPastDays) {
    const idempotencyKey = `${userId}:${row.localDate}`;
    const res = await finalizeDay(userId, row.localDate, timeZone, "midnight_catchup");
    if (!res.alreadyFinalized) {
      finalizedDates.push(row.localDate);
      const now = new Date();
      try {
        await db.insert(jobRuns).values({
          id: crypto.randomUUID(),
          jobName: "midnight_finalize",
          idempotencyKey,
          status: "succeeded",
          startedAt: now,
          finishedAt: now,
          details: { localDate: row.localDate, totalScore: res.totalScore },
        });
      } catch {
        // Ignore duplicate job_run idempotency key on concurrent retries
      }
    }
  }

  return { finalizedDates };
}

/**
 * Attaches an immutable post-7-day correction note without modifying historical scores (DR-010).
 * If the historical date had no record yet, creates it as 'unrecorded' (never 'open').
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function addCorrectionNote(params: {
  userId: string;
  localDate: string;
  timeZone?: string;
  noteText: string;
  affectedMeasureSlug?: string | null;
  claimedActualValue?: number | null;
  evidenceNote?: string | null;
}) {
  const db = getDb();
  const tz = params.timeZone ?? DEFAULT_TIMEZONE;
  const todayKey = toLocalDateKey(new Date(), tz);
  const day = await getOrCreateDailyRecord(
    params.userId,
    params.localDate,
    tz,
    params.localDate < todayKey ? "unrecorded" : "open",
  );
  const id = crypto.randomUUID();
  await db.insert(correctionNotes).values({
    id,
    userId: params.userId,
    dailyRecordId: day.id,
    noteText: params.noteText.trim(),
    affectedMeasureSlug: params.affectedMeasureSlug ?? null,
    claimedActualValue:
      params.claimedActualValue !== undefined && params.claimedActualValue !== null
        ? params.claimedActualValue.toFixed(4)
        : null,
    evidenceNote: params.evidenceNote?.trim() || null,
    createdAt: new Date(),
  });

  await recordAuditEvent({
    userId: params.userId,
    action: "day.correction_note_added",
    entityType: "daily_record",
    entityId: day.id,
    reason: params.noteText.trim(),
    metadata: { localDate: params.localDate, affectedMeasureSlug: params.affectedMeasureSlug },
  });

  return { id };
}
