-- Personal OS — Migration 0003: Daily Execution, Timers, Day Closure & Scoring Engine (MySQL 8.4.3)
-- Enforces:
--   * 6 pillars / 12 measures (total weight 100.0000), 30 pages/day reading target (old 20 deleted)
--   * No rest-day state: day_state strictly IN ('open', 'finalized', 'unrecorded')
--   * Single running timer per user (generated-column UNIQUE + ON DELETE RESTRICT)
--   * Single current score revision per daily snapshot (generated-column UNIQUE + ON DELETE RESTRICT)
--   * Immutable post-7-day historical records with separate correction_notes table (DR-010)

CREATE TABLE scoring_config_versions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  version_number INT NOT NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  current_user_id CHAR(36) GENERATED ALWAYS AS (IF(is_current = 1, user_id, NULL)) STORED,
  label VARCHAR(120) NOT NULL,
  effective_from DATE NOT NULL,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_scoring_cfg_user_ver (user_id, version_number),
  UNIQUE KEY uq_scoring_cfg_one_current (current_user_id),
  CONSTRAINT fk_scoring_cfg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT chk_scoring_cfg_ver CHECK (version_number >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE pillars (
  id CHAR(36) NOT NULL PRIMARY KEY,
  config_version_id CHAR(36) NOT NULL,
  slug VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  weight DECIMAL(12,4) NOT NULL,
  is_practice_only TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL,
  UNIQUE KEY uq_pillars_cfg_slug (config_version_id, slug),
  CONSTRAINT fk_pillars_cfg FOREIGN KEY (config_version_id) REFERENCES scoring_config_versions(id) ON DELETE CASCADE,
  CONSTRAINT chk_pillars_weight CHECK (weight >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE measures (
  id CHAR(36) NOT NULL PRIMARY KEY,
  config_version_id CHAR(36) NOT NULL,
  pillar_id CHAR(36) NOT NULL,
  slug VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  daily_target DECIMAL(12,4) NOT NULL,
  unit VARCHAR(32) NOT NULL,
  weight DECIMAL(12,4) NOT NULL,
  is_duration TINYINT(1) NOT NULL DEFAULT 0,
  completion_criteria TEXT NOT NULL,
  sort_order INT NOT NULL,
  UNIQUE KEY uq_measures_cfg_slug (config_version_id, slug),
  KEY idx_measures_pillar (pillar_id),
  CONSTRAINT fk_measures_cfg FOREIGN KEY (config_version_id) REFERENCES scoring_config_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_measures_pillar FOREIGN KEY (pillar_id) REFERENCES pillars(id) ON DELETE CASCADE,
  CONSTRAINT chk_measures_target CHECK (daily_target > 0),
  CONSTRAINT chk_measures_weight CHECK (weight >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE daily_records (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Accra',
  day_state VARCHAR(16) NOT NULL DEFAULT 'open',
  planned_focus_units INT NOT NULL DEFAULT 8,
  fixed_commitment_minutes INT NOT NULL DEFAULT 0,
  cycle_prepare_done TINYINT(1) NOT NULL DEFAULT 0,
  cycle_begin_done TINYINT(1) NOT NULL DEFAULT 0,
  cycle_execute_done TINYINT(1) NOT NULL DEFAULT 0,
  cycle_account_done TINYINT(1) NOT NULL DEFAULT 0,
  cycle_close_done TINYINT(1) NOT NULL DEFAULT 0,
  finalized_at DATETIME(3) NULL,
  locked_after DATE NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_daily_records_user_date (user_id, local_date),
  KEY idx_daily_records_state (user_id, day_state, local_date),
  CONSTRAINT fk_daily_records_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_daily_state_no_rest CHECK (day_state IN ('open', 'finalized', 'unrecorded')),
  CONSTRAINT chk_daily_focus_units CHECK (planned_focus_units = 8),
  CONSTRAINT chk_daily_fixed_mins CHECK (fixed_commitment_minutes BETWEEN 0 AND 1440),
  CONSTRAINT chk_daily_version CHECK (version >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fixed_commitments (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  daily_record_id CHAR(36) NOT NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(40) NOT NULL,
  start_time CHAR(5) NOT NULL,
  end_time CHAR(5) NOT NULL,
  duration_minutes INT NOT NULL,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_fixed_commitments_day (daily_record_id),
  CONSTRAINT fk_fixed_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fixed_day FOREIGN KEY (daily_record_id) REFERENCES daily_records(id) ON DELETE CASCADE,
  CONSTRAINT chk_fixed_duration CHECK (duration_minutes BETWEEN 1 AND 1440),
  CONSTRAINT chk_fixed_category CHECK (category IN ('class', 'exam', 'leadership', 'family', 'worship', 'health', 'travel', 'other'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE activity_entries (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  daily_record_id CHAR(36) NOT NULL,
  task_id CHAR(36) NULL,
  scheduled_block_number INT NULL,
  title VARCHAR(200) NOT NULL,
  defined_output VARCHAR(255) NOT NULL,
  actual_output TEXT NULL,
  quality_status VARCHAR(24) NOT NULL DEFAULT 'pending',
  evidence_note TEXT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'manual',
  duration_minutes DECIMAL(12,4) NOT NULL DEFAULT 0.0000,
  is_voided TINYINT(1) NOT NULL DEFAULT 0,
  void_reason TEXT NULL,
  edit_reason TEXT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_activity_day (daily_record_id, is_voided),
  KEY idx_activity_task (task_id),
  CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_activity_day FOREIGN KEY (daily_record_id) REFERENCES daily_records(id) ON DELETE CASCADE,
  CONSTRAINT fk_activity_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
  CONSTRAINT chk_activity_source CHECK (source IN ('timer', 'manual')),
  CONSTRAINT chk_activity_quality CHECK (quality_status IN ('pending', 'met', 'partial', 'missed')),
  CONSTRAINT chk_activity_block CHECK (scheduled_block_number IS NULL OR scheduled_block_number BETWEEN 1 AND 7),
  CONSTRAINT chk_activity_duration CHECK (duration_minutes >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE measure_attributions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  activity_entry_id CHAR(36) NOT NULL,
  daily_record_id CHAR(36) NOT NULL,
  measure_slug VARCHAR(64) NOT NULL,
  amount DECIMAL(12,4) NOT NULL,
  is_explicit TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  KEY idx_attr_day_measure (daily_record_id, measure_slug),
  KEY idx_attr_activity (activity_entry_id),
  CONSTRAINT fk_attr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_attr_activity FOREIGN KEY (activity_entry_id) REFERENCES activity_entries(id) ON DELETE CASCADE,
  CONSTRAINT fk_attr_day FOREIGN KEY (daily_record_id) REFERENCES daily_records(id) ON DELETE CASCADE,
  CONSTRAINT chk_attr_amount CHECK (amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE timer_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  active_user_id CHAR(36) GENERATED ALWAYS AS (IF(status = 'running', user_id, NULL)) STORED,
  task_id CHAR(36) NULL,
  scheduled_block_number INT NULL,
  title VARCHAR(200) NOT NULL,
  defined_output VARCHAR(255) NOT NULL,
  measure_slug VARCHAR(64) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'running',
  started_at_utc DATETIME(3) NOT NULL,
  stopped_at_utc DATETIME(3) NULL,
  timezone_at_start VARCHAR(64) NOT NULL DEFAULT 'Africa/Accra',
  total_seconds INT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_one_running_timer (active_user_id),
  KEY idx_timer_user_status (user_id, status),
  CONSTRAINT fk_timer_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timer_task FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
  CONSTRAINT chk_timer_status CHECK (status IN ('running', 'stopped', 'cancelled')),
  CONSTRAINT chk_timer_block CHECK (scheduled_block_number IS NULL OR scheduled_block_number BETWEEN 1 AND 7),
  CONSTRAINT chk_timer_seconds CHECK (total_seconds IS NULL OR total_seconds >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE time_segments (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  timer_session_id CHAR(36) NOT NULL,
  daily_record_id CHAR(36) NOT NULL,
  activity_entry_id CHAR(36) NULL,
  local_date DATE NOT NULL,
  start_utc DATETIME(3) NOT NULL,
  end_utc DATETIME(3) NOT NULL,
  duration_seconds INT NOT NULL,
  measure_slug VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_segments_user_date (user_id, local_date, start_utc),
  KEY idx_segments_timer (timer_session_id),
  CONSTRAINT fk_seg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_seg_timer FOREIGN KEY (timer_session_id) REFERENCES timer_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_seg_day FOREIGN KEY (daily_record_id) REFERENCES daily_records(id) ON DELETE CASCADE,
  CONSTRAINT fk_seg_activity FOREIGN KEY (activity_entry_id) REFERENCES activity_entries(id) ON DELETE SET NULL,
  CONSTRAINT chk_seg_duration CHECK (duration_seconds >= 0),
  CONSTRAINT chk_seg_order CHECK (end_utc >= start_utc)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE score_snapshots (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  daily_record_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_score_snapshot_day (daily_record_id),
  KEY idx_score_snapshot_user_date (user_id, local_date),
  CONSTRAINT fk_snap_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_snap_day FOREIGN KEY (daily_record_id) REFERENCES daily_records(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE score_revisions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  snapshot_id CHAR(36) NOT NULL,
  revision_number INT NOT NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  current_snapshot_id CHAR(36) GENERATED ALWAYS AS (IF(is_current = 1, snapshot_id, NULL)) STORED,
  config_version_id CHAR(36) NOT NULL,
  total_score DECIMAL(12,4) NOT NULL,
  breakdown_json JSON NOT NULL,
  trigger_reason VARCHAR(64) NOT NULL,
  edit_reason TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_score_rev_number (snapshot_id, revision_number),
  UNIQUE KEY uq_one_current_revision (current_snapshot_id),
  KEY idx_score_rev_user (user_id, created_at),
  CONSTRAINT fk_rev_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_rev_snapshot FOREIGN KEY (snapshot_id) REFERENCES score_snapshots(id) ON DELETE RESTRICT,
  CONSTRAINT fk_rev_cfg FOREIGN KEY (config_version_id) REFERENCES scoring_config_versions(id) ON DELETE RESTRICT,
  CONSTRAINT chk_rev_number CHECK (revision_number >= 1),
  CONSTRAINT chk_rev_score_range CHECK (total_score BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE correction_notes (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  daily_record_id CHAR(36) NOT NULL,
  note_text TEXT NOT NULL,
  affected_measure_slug VARCHAR(64) NULL,
  claimed_actual_value DECIMAL(12,4) NULL,
  evidence_note TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_correction_day (daily_record_id, created_at),
  CONSTRAINT fk_corr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_corr_day FOREIGN KEY (daily_record_id) REFERENCES daily_records(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
