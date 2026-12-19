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
