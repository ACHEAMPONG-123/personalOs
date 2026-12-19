import {
  mysqlTable,
  char,
  varchar,
  text,
  boolean,
  int,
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
