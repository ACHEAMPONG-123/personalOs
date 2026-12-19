import {
  mysqlTable,
  char,
  varchar,
  text,
  boolean,
  int,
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
