import {
  mysqlTable,
  char,
  varchar,
  text,
  boolean,
  int,
  bigint,
  decimal,
  date,
  datetime,
  json,
  index,
  uniqueIndex,
} from "drizzle-orm/mysql-core";

/**
 * Phase 1 Foundation Schema (MySQL 8.4.3 / InnoDB)
 * Every user-owned table carries an explicit user_id boundary (single-user now,
 * airtight authorization and future-safe ownership).
 */

export const users = mysqlTable(
  "users",
  {
    id: char("id", { length: 36 }).primaryKey(),
    email: varchar("email", { length: 191 }).notNull(),
    displayName: varchar("display_name", { length: 120 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_users_email").on(table.email)],
);

export const userSettings = mysqlTable(
  "user_settings",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    timezone: varchar("timezone", { length: 64 }).notNull().default("Africa/Accra"),
    weekStartDay: int("week_start_day").notNull().default(1), // 1 = Monday
    theme: varchar("theme", { length: 16 }).notNull().default("dark"),
    reportingCurrency: varchar("reporting_currency", { length: 3 }).notNull().default("USD"),
    displayCurrency: varchar("display_currency", { length: 3 }).notNull().default("GHS"),
    dailyReadingTargetPages: int("daily_reading_target_pages").notNull().default(30),
    dailyFocusUnitsTarget: int("daily_focus_units_target").notNull().default(8),
    appLockEnabled: boolean("app_lock_enabled").notNull().default(false),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_user_settings_user").on(table.userId)],
);

export const sessions = mysqlTable(
  "sessions",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: char("token_hash", { length: 64 }).notNull(), // SHA-256 hex of opaque token
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: varchar("user_agent", { length: 255 }),
    lastReauthAt: datetime("last_reauth_at", { mode: "date", fsp: 3 }),
    expiresAt: datetime("expires_at", { mode: "date", fsp: 3 }).notNull(),
    revokedAt: datetime("revoked_at", { mode: "date", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    lastSeenAt: datetime("last_seen_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex("uq_sessions_token_hash").on(table.tokenHash),
    index("idx_sessions_user_expires").on(table.userId, table.expiresAt),
  ],
);

export const loginAttempts = mysqlTable(
  "login_attempts",
  {
    id: char("id", { length: 36 }).primaryKey(),
    email: varchar("email", { length: 191 }).notNull(),
    ipAddress: varchar("ip_address", { length: 64 }).notNull(),
    succeeded: boolean("succeeded").notNull(),
    attemptedAt: datetime("attempted_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_login_attempts_lookup").on(table.email, table.ipAddress, table.attemptedAt)],
);

export const auditEvents = mysqlTable(
  "audit_events",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 }).references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: char("entity_id", { length: 36 }),
    reason: text("reason"),
    metadata: json("metadata"),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    index("idx_audit_events_user_created").on(table.userId, table.createdAt),
    index("idx_audit_events_entity").on(table.entityType, table.entityId),
  ],
);

export const jobRuns = mysqlTable(
  "job_runs",
  {
    id: char("id", { length: 36 }).primaryKey(),
    jobName: varchar("job_name", { length: 100 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 120 }),
    status: varchar("status", { length: 32 }).notNull(), // running | succeeded | failed
    startedAt: datetime("started_at", { mode: "date", fsp: 3 }).notNull(),
    finishedAt: datetime("finished_at", { mode: "date", fsp: 3 }),
    errorMessage: text("error_message"),
    details: json("details"),
  },
  (table) => [
    uniqueIndex("uq_job_runs_idempotency").on(table.jobName, table.idempotencyKey),
    index("idx_job_runs_status").on(table.jobName, table.status, table.startedAt),
  ],
);

/**
 * Phase 2 Schema — Constitution, Life Domains & Month-Bound Goal Hierarchy
 */

export const constitutionVersions = mysqlTable(
  "constitution_versions",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    versionNumber: int("version_number").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    title: varchar("title", { length: 160 }).notNull(),
    reviewCycle: varchar("review_cycle", { length: 32 }).notNull().default("initial"),
    contentJson: json("content_json").notNull(),
    amendmentReason: text("amendment_reason"),
    evidenceNote: text("evidence_note"),
    expectedBenefit: text("expected_benefit"),
    risksNote: text("risks_note"),
    effectiveDate: date("effective_date", { mode: "string" }).notNull(),
    priorVersionId: char("prior_version_id", { length: 36 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_constitution_user_ver").on(table.userId, table.versionNumber)],
);

export const decisionRecords = mysqlTable(
  "decision_records",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    impactLevel: varchar("impact_level", { length: 24 }).notNull(),
    prayerCompleted: boolean("prayer_completed").notNull().default(false),
    alignmentCheck: text("alignment_check").notNull(),
    longTermConsequences: text("long_term_consequences").notNull(),
    displacedOpportunities: text("displaced_opportunities"),
    capacityAssessment: text("capacity_assessment").notNull(),
    strategicFinancialValue: text("strategic_financial_value").notNull(),
    decisionOutcome: text("decision_outcome").notNull(),
    reviewConditions: text("review_conditions"),
    reviewDate: date("review_date", { mode: "string" }),
    status: varchar("status", { length: 24 }).notNull().default("decided"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_decisions_user_created").on(table.userId, table.createdAt)],
);

export const lifeDomains = mysqlTable(
  "life_domains",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: varchar("slug", { length: 64 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description").notNull(),
    evidenceGuide: text("evidence_guide").notNull(),
    discretionaryRank: int("discretionary_rank"),
    sortOrder: int("sort_order").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex("uq_life_domains_user_slug").on(table.userId, table.slug),
    index("idx_life_domains_user_sort").on(table.userId, table.sortOrder),
  ],
);

export const goals = mysqlTable(
  "goals",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    domainId: char("domain_id", { length: 36 })
      .notNull()
      .references(() => lifeDomains.id, { onDelete: "restrict" }),
    parentGoalId: char("parent_goal_id", { length: 36 }),
    level: varchar("level", { length: 16 }).notNull(), // year | quarter | month | week | day
    goalType: varchar("goal_type", { length: 16 }).notNull(), // effort | outcome
    periodKey: varchar("period_key", { length: 20 }).notNull(),
    monthKey: char("month_key", { length: 7 }),
    periodStart: date("period_start", { mode: "string" }).notNull(),
    periodEnd: date("period_end", { mode: "string" }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    resultStatement: text("result_statement").notNull(),
    reason: text("reason").notNull(),
    deadline: date("deadline", { mode: "string" }).notNull(),
    measureLabel: varchar("measure_label", { length: 120 }).notNull(),
    targetValue: decimal("target_value", { precision: 12, scale: 4 }).notNull(),
    measureUnit: varchar("measure_unit", { length: 40 }).notNull(),
    evidenceCriteria: text("evidence_criteria").notNull(),
    qualityCriteria: text("quality_criteria").notNull(),
    resourcesNeeded: text("resources_needed"),
    nextAction: varchar("next_action", { length: 255 }).notNull(),
    isPrincipalPriority: boolean("is_principal_priority").notNull().default(false),
    priorityRank: int("priority_rank"),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    version: int("version").notNull().default(1),
    closedAt: datetime("closed_at", { mode: "date", fsp: 3 }),
    closeNote: text("close_note"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    index("idx_goals_user_level_period").on(table.userId, table.level, table.periodKey),
    index("idx_goals_user_month").on(table.userId, table.monthKey),
    index("idx_goals_parent").on(table.parentGoalId),
    index("idx_goals_domain").on(table.domainId),
    index("idx_goals_priority").on(
      table.userId,
      table.level,
      table.periodKey,
      table.isPrincipalPriority,
      table.status,
    ),
  ],
);

export const goalStatusHistory = mysqlTable(
  "goal_status_history",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalId: char("goal_id", { length: 36 })
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    fromStatus: varchar("from_status", { length: 20 }),
    toStatus: varchar("to_status", { length: 20 }).notNull(),
    note: text("note"),
    changedAt: datetime("changed_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_goal_history_goal").on(table.goalId, table.changedAt)],
);

export const goalMilestones = mysqlTable(
  "goal_milestones",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalId: char("goal_id", { length: 36 })
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    weight: decimal("weight", { precision: 12, scale: 4 }).notNull().default("1.0000"),
    dueDate: date("due_date", { mode: "string" }),
    evidenceNote: text("evidence_note"),
    isCompleted: boolean("is_completed").notNull().default(false),
    completedAt: datetime("completed_at", { mode: "date", fsp: 3 }),
    sortOrder: int("sort_order").notNull().default(1),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_milestones_goal").on(table.goalId, table.sortOrder)],
);

export const taskTemplates = mysqlTable(
  "task_templates",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    domainId: char("domain_id", { length: 36 })
      .notNull()
      .references(() => lifeDomains.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 200 }).notNull(),
    expectedOutput: varchar("expected_output", { length: 255 }).notNull(),
    qualityCriteria: text("quality_criteria"),
    estimatedMinutes: int("estimated_minutes").notNull().default(90),
    daysOfWeekJson: json("days_of_week_json").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_task_templates_user").on(table.userId, table.isActive)],
);

export const tasks = mysqlTable(
  "tasks",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    weeklyGoalId: char("weekly_goal_id", { length: 36 })
      .notNull()
      .references(() => goals.id, { onDelete: "restrict" }),
    templateId: char("template_id", { length: 36 }).references(() => taskTemplates.id, {
      onDelete: "set null",
    }),
    domainId: char("domain_id", { length: 36 })
      .notNull()
      .references(() => lifeDomains.id, { onDelete: "restrict" }),
    localDate: date("local_date", { mode: "string" }).notNull(),
    monthKey: char("month_key", { length: 7 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    expectedOutput: varchar("expected_output", { length: 255 }).notNull(),
    qualityCriteria: text("quality_criteria"),
    evidenceNote: text("evidence_note"),
    estimatedMinutes: int("estimated_minutes").notNull().default(90),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    isCompleted: boolean("is_completed").notNull().default(false),
    completedAt: datetime("completed_at", { mode: "date", fsp: 3 }),
    version: int("version").notNull().default(1),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    index("idx_tasks_user_date").on(table.userId, table.localDate),
    index("idx_tasks_user_month").on(table.userId, table.monthKey),
    index("idx_tasks_weekly_goal").on(table.weeklyGoalId),
  ],
);

export const taskDependencies = mysqlTable(
  "task_dependencies",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    taskId: char("task_id", { length: 36 })
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    dependsOnTaskId: char("depends_on_task_id", { length: 36 })
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_task_dep").on(table.taskId, table.dependsOnTaskId)],
);

/**
 * Phase 3 Schema — Daily Execution, Timers, Closure & Versioned Scoring Engine
 */

export const scoringConfigVersions = mysqlTable(
  "scoring_config_versions",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    versionNumber: int("version_number").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    label: varchar("label", { length: 120 }).notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    notes: text("notes"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_scoring_cfg_user_ver").on(table.userId, table.versionNumber)],
);

export const pillars = mysqlTable(
  "pillars",
  {
    id: char("id", { length: 36 }).primaryKey(),
    configVersionId: char("config_version_id", { length: 36 })
      .notNull()
      .references(() => scoringConfigVersions.id, { onDelete: "cascade" }),
    slug: varchar("slug", { length: 64 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    weight: decimal("weight", { precision: 12, scale: 4 }).notNull(),
    isPracticeOnly: boolean("is_practice_only").notNull().default(false),
    sortOrder: int("sort_order").notNull(),
  },
  (table) => [uniqueIndex("uq_pillars_cfg_slug").on(table.configVersionId, table.slug)],
);

export const measures = mysqlTable(
  "measures",
  {
    id: char("id", { length: 36 }).primaryKey(),
    configVersionId: char("config_version_id", { length: 36 })
      .notNull()
      .references(() => scoringConfigVersions.id, { onDelete: "cascade" }),
    pillarId: char("pillar_id", { length: 36 })
      .notNull()
      .references(() => pillars.id, { onDelete: "cascade" }),
    slug: varchar("slug", { length: 64 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    dailyTarget: decimal("daily_target", { precision: 12, scale: 4 }).notNull(),
    unit: varchar("unit", { length: 32 }).notNull(),
    weight: decimal("weight", { precision: 12, scale: 4 }).notNull(),
    isDuration: boolean("is_duration").notNull().default(false),
    completionCriteria: text("completion_criteria").notNull(),
    sortOrder: int("sort_order").notNull(),
  },
  (table) => [uniqueIndex("uq_measures_cfg_slug").on(table.configVersionId, table.slug)],
);

export const dailyRecords = mysqlTable(
  "daily_records",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDate: date("local_date", { mode: "string" }).notNull(),
    timezone: varchar("timezone", { length: 64 }).notNull().default("Africa/Accra"),
    dayState: varchar("day_state", { length: 16 }).notNull().default("open"),
    plannedFocusUnits: int("planned_focus_units").notNull().default(8),
    fixedCommitmentMinutes: int("fixed_commitment_minutes").notNull().default(0),
    cyclePrepareDone: boolean("cycle_prepare_done").notNull().default(false),
    cycleBeginDone: boolean("cycle_begin_done").notNull().default(false),
    cycleExecuteDone: boolean("cycle_execute_done").notNull().default(false),
    cycleAccountDone: boolean("cycle_account_done").notNull().default(false),
    cycleCloseDone: boolean("cycle_close_done").notNull().default(false),
    finalizedAt: datetime("finalized_at", { mode: "date", fsp: 3 }),
    lockedAfter: date("locked_after", { mode: "string" }).notNull(),
    version: int("version").notNull().default(1),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex("uq_daily_records_user_date").on(table.userId, table.localDate),
    index("idx_daily_records_state").on(table.userId, table.dayState, table.localDate),
  ],
);

export const fixedCommitments = mysqlTable(
  "fixed_commitments",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dailyRecordId: char("daily_record_id", { length: 36 })
      .notNull()
      .references(() => dailyRecords.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 180 }).notNull(),
    category: varchar("category", { length: 40 }).notNull(),
    startTime: char("start_time", { length: 5 }).notNull(),
    endTime: char("end_time", { length: 5 }).notNull(),
    durationMinutes: int("duration_minutes").notNull(),
    notes: text("notes"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_fixed_commitments_day").on(table.dailyRecordId)],
);

export const activityEntries = mysqlTable(
  "activity_entries",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dailyRecordId: char("daily_record_id", { length: 36 })
      .notNull()
      .references(() => dailyRecords.id, { onDelete: "cascade" }),
    taskId: char("task_id", { length: 36 }).references(() => tasks.id, { onDelete: "set null" }),
    scheduledBlockNumber: int("scheduled_block_number"),
    title: varchar("title", { length: 200 }).notNull(),
    definedOutput: varchar("defined_output", { length: 255 }).notNull(),
    actualOutput: text("actual_output"),
    qualityStatus: varchar("quality_status", { length: 24 }).notNull().default("pending"),
    evidenceNote: text("evidence_note"),
    source: varchar("source", { length: 16 }).notNull().default("manual"),
    durationMinutes: decimal("duration_minutes", { precision: 12, scale: 4 })
      .notNull()
      .default("0.0000"),
    isVoided: boolean("is_voided").notNull().default(false),
    voidReason: text("void_reason"),
    editReason: text("edit_reason"),
    version: int("version").notNull().default(1),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_activity_day").on(table.dailyRecordId, table.isVoided)],
);

export const measureAttributions = mysqlTable(
  "measure_attributions",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activityEntryId: char("activity_entry_id", { length: 36 })
      .notNull()
      .references(() => activityEntries.id, { onDelete: "cascade" }),
    dailyRecordId: char("daily_record_id", { length: 36 })
      .notNull()
      .references(() => dailyRecords.id, { onDelete: "cascade" }),
    measureSlug: varchar("measure_slug", { length: 64 }).notNull(),
    amount: decimal("amount", { precision: 12, scale: 4 }).notNull(),
    isExplicit: boolean("is_explicit").notNull().default(true),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_attr_day_measure").on(table.dailyRecordId, table.measureSlug)],
);

export const timerSessions = mysqlTable(
  "timer_sessions",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    taskId: char("task_id", { length: 36 }).references(() => tasks.id, { onDelete: "set null" }),
    scheduledBlockNumber: int("scheduled_block_number"),
    title: varchar("title", { length: 200 }).notNull(),
    definedOutput: varchar("defined_output", { length: 255 }).notNull(),
    measureSlug: varchar("measure_slug", { length: 64 }),
    status: varchar("status", { length: 16 }).notNull().default("running"),
    startedAtUtc: datetime("started_at_utc", { mode: "date", fsp: 3 }).notNull(),
    stoppedAtUtc: datetime("stopped_at_utc", { mode: "date", fsp: 3 }),
    timezoneAtStart: varchar("timezone_at_start", { length: 64 }).notNull().default("Africa/Accra"),
    totalSeconds: int("total_seconds"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_timer_user_status").on(table.userId, table.status)],
);

export const timeSegments = mysqlTable(
  "time_segments",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    timerSessionId: char("timer_session_id", { length: 36 })
      .notNull()
      .references(() => timerSessions.id, { onDelete: "cascade" }),
    dailyRecordId: char("daily_record_id", { length: 36 })
      .notNull()
      .references(() => dailyRecords.id, { onDelete: "cascade" }),
    activityEntryId: char("activity_entry_id", { length: 36 }).references(
      () => activityEntries.id,
      { onDelete: "set null" },
    ),
    localDate: date("local_date", { mode: "string" }).notNull(),
    startUtc: datetime("start_utc", { mode: "date", fsp: 3 }).notNull(),
    endUtc: datetime("end_utc", { mode: "date", fsp: 3 }).notNull(),
    durationSeconds: int("duration_seconds").notNull(),
    measureSlug: varchar("measure_slug", { length: 64 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_segments_user_date").on(table.userId, table.localDate, table.startUtc)],
);

export const scoreSnapshots = mysqlTable(
  "score_snapshots",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dailyRecordId: char("daily_record_id", { length: 36 })
      .notNull()
      .references(() => dailyRecords.id, { onDelete: "cascade" }),
    localDate: date("local_date", { mode: "string" }).notNull(),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_score_snapshot_day").on(table.dailyRecordId)],
);

export const scoreRevisions = mysqlTable(
  "score_revisions",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    snapshotId: char("snapshot_id", { length: 36 })
      .notNull()
      .references(() => scoreSnapshots.id, { onDelete: "restrict" }),
    revisionNumber: int("revision_number").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    configVersionId: char("config_version_id", { length: 36 })
      .notNull()
      .references(() => scoringConfigVersions.id, { onDelete: "restrict" }),
    totalScore: decimal("total_score", { precision: 12, scale: 4 }).notNull(),
    breakdownJson: json("breakdown_json").notNull(),
    triggerReason: varchar("trigger_reason", { length: 64 }).notNull(),
    editReason: text("edit_reason"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_score_rev_number").on(table.snapshotId, table.revisionNumber)],
);

export const correctionNotes = mysqlTable(
  "correction_notes",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dailyRecordId: char("daily_record_id", { length: 36 })
      .notNull()
      .references(() => dailyRecords.id, { onDelete: "cascade" }),
    noteText: text("note_text").notNull(),
    affectedMeasureSlug: varchar("affected_measure_slug", { length: 64 }),
    claimedActualValue: decimal("claimed_actual_value", { precision: 12, scale: 4 }),
    evidenceNote: text("evidence_note"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_correction_day").on(table.dailyRecordId, table.createdAt)],
);

/**
 * Phase 4 Schema — Offline Sync Operations & Conflict Resolution
 */

export const syncOperations = mysqlTable(
  "sync_operations",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    operationId: char("operation_id", { length: 36 }).notNull(),
    deviceId: varchar("device_id", { length: 80 }).notNull(),
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: char("entity_id", { length: 36 }).notNull(),
    mutationType: varchar("mutation_type", { length: 16 }).notNull(),
    baseVersion: int("base_version"),
    clientCreatedAtUtc: datetime("client_created_at_utc", { mode: "date", fsp: 3 }).notNull(),
    status: varchar("status", { length: 24 }).notNull(),
    responseJson: json("response_json"),
    processedAt: datetime("processed_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex("uq_sync_op_user_opid").on(table.userId, table.operationId),
    index("idx_sync_op_user_processed").on(table.userId, table.processedAt),
  ],
);

export const syncConflicts = mysqlTable(
  "sync_conflicts",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    operationId: char("operation_id", { length: 36 }).notNull(),
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: char("entity_id", { length: 36 }).notNull(),
    baseVersion: int("base_version"),
    serverVersion: int("server_version").notNull(),
    clientPayloadJson: json("client_payload_json").notNull(),
    serverSnapshotJson: json("server_snapshot_json").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("open"),
    resolutionChoice: varchar("resolution_choice", { length: 32 }),
    resolvedAt: datetime("resolved_at", { mode: "date", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [index("idx_sync_conflicts_user_status").on(table.userId, table.status, table.createdAt)],
);

/**
 * Phase 5 Schema — Personal Modules (Bible, Reading, Academics, Delivery/Content, Business/Finance)
 */

export const bibleBooks = mysqlTable("bible_books", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  bookName: varchar("book_name", { length: 64 }).notNull(),
  totalChapters: int("total_chapters").notNull(),
  weekStartDate: date("week_start_date", { mode: "string" }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  completedAt: datetime("completed_at", { mode: "date", fsp: 3 }),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const bibleStudyChapters = mysqlTable(
  "bible_study_chapters",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bibleBookId: char("bible_book_id", { length: 36 })
      .notNull()
      .references(() => bibleBooks.id, { onDelete: "cascade" }),
    chapterNumber: int("chapter_number").notNull(),
    localDate: date("local_date", { mode: "string" }).notNull(),
    prayerStarted: boolean("prayer_started").notNull().default(false),
    prayerEnded: boolean("prayer_ended").notNull().default(false),
    observations: text("observations").notNull(),
    interpretations: text("interpretations").notNull(),
    lessons: text("lessons").notNull(),
    practicalApplication: text("practical_application").notNull(),
    questions: text("questions"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_bible_chapter").on(table.bibleBookId, table.chapterNumber)],
);

export const bibleDifficultPassages = mysqlTable("bible_difficult_passages", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  bibleBookId: char("bible_book_id", { length: 36 })
    .notNull()
    .references(() => bibleBooks.id, { onDelete: "cascade" }),
  referenceText: varchar("reference_text", { length: 80 }).notNull(),
  questionText: text("question_text").notNull(),
  sourceNotes: text("source_notes"),
  status: varchar("status", { length: 20 }).notNull().default("open"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const books = mysqlTable("books", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  author: varchar("author", { length: 160 }).notNull(),
  format: varchar("format", { length: 20 }).notNull(),
  totalPages: int("total_pages"),
  totalChapters: int("total_chapters"),
  totalAudioMinutes: int("total_audio_minutes"),
  pagesCompleted: int("pages_completed").notNull().default(0),
  chaptersCompleted: int("chapters_completed").notNull().default(0),
  audioMinutesCompleted: int("audio_minutes_completed").notNull().default(0),
  status: varchar("status", { length: 20 }).notNull().default("reading"),
  centralIdeaReflection: text("central_idea_reflection"),
  finalSummary: text("final_summary"),
  ratingUsefulness: int("rating_usefulness"),
  ratingRelevance: int("rating_relevance"),
  ratingQuality: int("rating_quality"),
  ratingImpact: int("rating_impact"),
  ratingOverall: int("rating_overall"),
  lastRevisitedAt: date("last_revisited_at", { mode: "string" }),
  startedAt: date("started_at", { mode: "string" }).notNull(),
  completedAt: datetime("completed_at", { mode: "date", fsp: 3 }),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const readingSessions = mysqlTable("reading_sessions", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  bookId: char("book_id", { length: 36 })
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  pagesRead: int("pages_read").notNull().default(0),
  durationMinutes: int("duration_minutes").notNull().default(0),
  audioTimestampNote: varchar("audio_timestamp_note", { length: 120 }),
  chapterNotes: text("chapter_notes"),
  difficultConcepts: text("difficult_concepts"),
  reflection: text("reflection"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const bookLessons = mysqlTable("book_lessons", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  bookId: char("book_id", { length: 36 })
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  lessonText: text("lesson_text").notNull(),
  practicalAction: text("practical_action").notNull(),
  actionApplied: boolean("action_applied").notNull().default(false),
  lastRevisitedAt: date("last_revisited_at", { mode: "string" }),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const gradingScales = mysqlTable("grading_scales", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const gradingScaleBands = mysqlTable("grading_scale_bands", {
  id: char("id", { length: 36 }).primaryKey(),
  scaleId: char("scale_id", { length: 36 })
    .notNull()
    .references(() => gradingScales.id, { onDelete: "cascade" }),
  letterGrade: varchar("letter_grade", { length: 8 }).notNull(),
  minPercentage: decimal("min_percentage", { precision: 6, scale: 2 }).notNull(),
  maxPercentage: decimal("max_percentage", { precision: 6, scale: 2 }).notNull(),
  gradePoint: decimal("grade_point", { precision: 5, scale: 3 }).notNull(),
  sortOrder: int("sort_order").notNull(),
});

export const academicSemesters = mysqlTable("academic_semesters", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  academicYear: varchar("academic_year", { length: 20 }).notNull(),
  semesterName: varchar("semester_name", { length: 60 }).notNull(),
  targetGpa: decimal("target_gpa", { precision: 4, scale: 2 }).notNull().default("3.60"),
  isCurrent: boolean("is_current").notNull().default(false),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const courses = mysqlTable("courses", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  semesterId: char("semester_id", { length: 36 })
    .notNull()
    .references(() => academicSemesters.id, { onDelete: "cascade" }),
  courseCode: varchar("course_code", { length: 24 }).notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  creditHours: decimal("credit_hours", { precision: 5, scale: 2 }).notNull(),
  lecturer: varchar("lecturer", { length: 120 }),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const assessments = mysqlTable("assessments", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  courseId: char("course_id", { length: 36 })
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 160 }).notNull(),
  category: varchar("category", { length: 32 }).notNull(),
  weightPercent: decimal("weight_percent", { precision: 6, scale: 2 }).notNull(),
  maxScore: decimal("max_score", { precision: 8, scale: 2 }).notNull().default("100.00"),
  earnedScore: decimal("earned_score", { precision: 8, scale: 2 }),
  dueDate: date("due_date", { mode: "string" }),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const devProjects = mysqlTable("dev_projects", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  projectType: varchar("project_type", { length: 24 }).notNull(),
  workClassification: varchar("work_classification", { length: 24 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  localPathOrUrl: varchar("local_path_or_url", { length: 255 }),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  completionChecklistJson: json("completion_checklist_json"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const contentDrafts = mysqlTable("content_drafts", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  sourceBookId: char("source_book_id", { length: 36 }).references(() => books.id, {
    onDelete: "set null",
  }),
  sourceLessonId: char("source_lesson_id", { length: 36 }).references(() => bookLessons.id, {
    onDelete: "set null",
  }),
  title: varchar("title", { length: 180 }).notNull(),
  format: varchar("format", { length: 32 }).notNull(),
  platform: varchar("platform", { length: 32 }).notNull().default("WhatsApp"),
  traditionTag: varchar("tradition_tag", { length: 40 }),
  bodyText: text("body_text").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("draft"),
  draftedDate: date("drafted_date", { mode: "string" }).notNull(),
  publishedAt: datetime("published_at", { mode: "date", fsp: 3 }),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const crmClients = mysqlTable("crm_clients", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  contactInfo: varchar("contact_info", { length: 200 }),
  stage: varchar("stage", { length: 24 }).notNull().default("prospecting"),
  isPayingClient: boolean("is_paying_client").notNull().default(false),
  firstPaidAt: datetime("first_paid_at", { mode: "date", fsp: 3 }),
  notes: text("notes"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const invoices = mysqlTable(
  "invoices",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: char("client_id", { length: 36 })
      .notNull()
      .references(() => crmClients.id, { onDelete: "restrict" }),
    invoiceNumber: varchar("invoice_number", { length: 40 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    amountOriginal: decimal("amount_original", { precision: 14, scale: 2 }).notNull(),
    fxRateToUsd: decimal("fx_rate_to_usd", { precision: 12, scale: 6 }).notNull(),
    fxDate: date("fx_date", { mode: "string" }).notNull(),
    fxSource: varchar("fx_source", { length: 80 }).notNull(),
    amountUsd: decimal("amount_usd", { precision: 14, scale: 2 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("sent"),
    issuedDate: date("issued_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_invoice_num").on(table.userId, table.invoiceNumber)],
);

export const financeTransactions = mysqlTable("finance_transactions", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  clientId: char("client_id", { length: 36 }).references(() => crmClients.id, {
    onDelete: "set null",
  }),
  invoiceId: char("invoice_id", { length: 36 }).references(() => invoices.id, {
    onDelete: "set null",
  }),
  entryType: varchar("entry_type", { length: 24 }).notNull(),
  scope: varchar("scope", { length: 16 }).notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  description: varchar("description", { length: 255 }).notNull(),
  currency: char("currency", { length: 3 }).notNull(),
  amountOriginal: decimal("amount_original", { precision: 14, scale: 2 }).notNull(),
  fxRateToUsd: decimal("fx_rate_to_usd", { precision: 12, scale: 6 }).notNull(),
  fxDate: date("fx_date", { mode: "string" }).notNull(),
  fxSource: varchar("fx_source", { length: 80 }).notNull(),
  amountUsd: decimal("amount_usd", { precision: 14, scale: 2 }).notNull(),
  transactionDate: date("transaction_date", { mode: "string" }).notNull(),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

/**
 * Phase 6 Schema — Local PDF Library & Google Calendar Offline Queue
 */

export const documents = mysqlTable("documents", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  author: varchar("author", { length: 160 }),
  sourceLabel: varchar("source_label", { length: 160 }),
  category: varchar("category", { length: 64 }).notNull(),
  tagsJson: json("tags_json"),
  notes: text("notes"),
  originalFilename: varchar("original_filename", { length: 255 }).notNull(),
  storedFilename: varchar("stored_filename", { length: 64 }).notNull(),
  fileSizeBytes: bigint("file_size_bytes", { mode: "number" }).notNull(),
  sha256Hash: char("sha256_hash", { length: 64 }).notNull(),
  pageCount: int("page_count").notNull().default(0),
  extractionStatus: varchar("extraction_status", { length: 24 }).notNull().default("pending"),
  ocrStatus: varchar("ocr_status", { length: 24 }).notNull().default("not_needed"),
  isScannedPdf: boolean("is_scanned_pdf").notNull().default(false),
  linkedEntityType: varchar("linked_entity_type", { length: 40 }),
  linkedEntityId: char("linked_entity_id", { length: 36 }),
  uploadedAt: datetime("uploaded_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const documentPages = mysqlTable(
  "document_pages",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    documentId: char("document_id", { length: 36 })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    pageNumber: int("page_number").notNull(),
    extractionSource: varchar("extraction_source", { length: 16 }).notNull().default("text"),
    needsOcr: boolean("needs_ocr").notNull().default(false),
    isUncertain: boolean("is_uncertain").notNull().default(false),
    textContent: text("text_content").notNull(),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_doc_page").on(table.documentId, table.pageNumber)],
);

export const googleCalendarConnections = mysqlTable(
  "google_calendar_connections",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    googleEmail: varchar("google_email", { length: 191 }),
    dedicatedCalendarId: varchar("dedicated_calendar_id", { length: 191 }),
    primarySyncToken: varchar("primary_sync_token", { length: 255 }),
    dedicatedSyncToken: varchar("dedicated_sync_token", { length: 255 }),
    encryptedTokensBlob: text("encrypted_tokens_blob").notNull(),
    scopeGranted: text("scope_granted").notNull(),
    lastSyncAt: datetime("last_sync_at", { mode: "date", fsp: 3 }),
    lastError: text("last_error"),
    status: varchar("status", { length: 24 }).notNull().default("connected"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_gcal_conn_user").on(table.userId)],
);

export const calendarEvents = mysqlTable(
  "calendar_events",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ownership: varchar("ownership", { length: 24 }).notNull().default("personal_os"),
    googleCalendarId: varchar("google_calendar_id", { length: 191 }),
    googleEventId: varchar("google_event_id", { length: 191 }),
    icalUid: varchar("ical_uid", { length: 191 }).notNull(),
    remoteEtag: varchar("remote_etag", { length: 120 }),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    startUtc: datetime("start_utc", { mode: "date", fsp: 3 }).notNull(),
    endUtc: datetime("end_utc", { mode: "date", fsp: 3 }).notNull(),
    localDate: date("local_date", { mode: "string" }).notNull(),
    syncState: varchar("sync_state", { length: 24 }).notNull().default("pending"),
    isDeleted: boolean("is_deleted").notNull().default(false),
    conflictRemoteJson: json("conflict_remote_json"),
    version: int("version").notNull().default(1),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_cal_ical_uid").on(table.userId, table.icalUid)],
);

export const calendarSyncQueue = mysqlTable(
  "calendar_sync_queue",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    calendarEventId: char("calendar_event_id", { length: 36 })
      .notNull()
      .references(() => calendarEvents.id, { onDelete: "cascade" }),
    operationId: char("operation_id", { length: 36 }).notNull(),
    actionType: varchar("action_type", { length: 16 }).notNull(),
    payloadJson: json("payload_json").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("pending"),
    attempts: int("attempts").notNull().default(0),
    nextRetryAt: datetime("next_retry_at", { mode: "date", fsp: 3 }),
    lastError: text("last_error"),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_cal_queue_op").on(table.userId, table.operationId)],
);

/**
 * Phase 7 & 8 Schema — Accountability, Reviews, XP Ledger, Separate Measurements & Backups
 */

export const missedCommitments = mysqlTable("missed_commitments", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  plannedDescription: varchar("planned_description", { length: 255 }).notNull(),
  actualDescription: varchar("actual_description", { length: 255 }).notNull(),
  reasonCategory: varchar("reason_category", { length: 40 }).notNull(),
  writtenExplanation: text("written_explanation").notNull(),
  underlyingCause: text("underlying_cause").notNull(),
  isAvoidable: boolean("is_avoidable").notNull().default(true),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const correctiveActions = mysqlTable("corrective_actions", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  missedCommitmentId: char("missed_commitment_id", { length: 36 }).references(
    () => missedCommitments.id,
    { onDelete: "set null" },
  ),
  patternKey: varchar("pattern_key", { length: 64 }),
  actionText: text("action_text").notNull(),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  successEvidence: varchar("success_evidence", { length: 255 }).notNull(),
  reviewDate: date("review_date", { mode: "string" }).notNull(),
  status: varchar("status", { length: 24 }).notNull().default("open"),
  recurrenceCount: int("recurrence_count").notNull().default(1),
  completedAt: datetime("completed_at", { mode: "date", fsp: 3 }),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
  updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
});

export const distractionLogs = mysqlTable("distraction_logs", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  triggerSource: varchar("trigger_source", { length: 80 }).notNull(),
  durationMinutes: int("duration_minutes").notNull().default(0),
  contextNote: text("context_note"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const reviews = mysqlTable(
  "reviews",
  {
    id: char("id", { length: 36 }).primaryKey(),
    userId: char("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    periodType: varchar("period_type", { length: 16 }).notNull(),
    periodKey: varchar("period_key", { length: 24 }).notNull(),
    answersJson: json("answers_json").notNull(),
    summaryNote: text("summary_note"),
    completedAt: datetime("completed_at", { mode: "date", fsp: 3 }).notNull(),
    createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "date", fsp: 3 }).notNull(),
  },
  (table) => [uniqueIndex("uq_reviews_user_period").on(table.userId, table.periodType, table.periodKey)],
);

export const xpLedger = mysqlTable("xp_ledger", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  deltaXp: int("delta_xp").notNull(),
  sourceType: varchar("source_type", { length: 40 }).notNull(),
  sourceId: char("source_id", { length: 36 }),
  note: varchar("note", { length: 255 }).notNull(),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const separateMeasurements = mysqlTable("separate_measurements", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  systemType: varchar("system_type", { length: 24 }).notNull(),
  metricLabel: varchar("metric_label", { length: 120 }).notNull(),
  metricValue: varchar("metric_value", { length: 120 }).notNull(),
  notes: text("notes"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});

export const backupRuns = mysqlTable("backup_runs", {
  id: char("id", { length: 36 }).primaryKey(),
  userId: char("user_id", { length: 36 }).references(() => users.id, { onDelete: "set null" }),
  backupTier: varchar("backup_tier", { length: 16 }).notNull(),
  bundlePath: varchar("bundle_path", { length: 255 }).notNull(),
  manifestSha256: char("manifest_sha256", { length: 64 }).notNull(),
  totalBytes: bigint("total_bytes", { mode: "number" }).notNull(),
  externalCopyStatus: varchar("external_copy_status", { length: 24 }).notNull().default("not_attached"),
  restoreVerifiedAt: datetime("restore_verified_at", { mode: "date", fsp: 3 }),
  status: varchar("status", { length: 24 }).notNull().default("succeeded"),
  errorMessage: text("error_message"),
  createdAt: datetime("created_at", { mode: "date", fsp: 3 }).notNull(),
});
