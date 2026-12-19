-- Personal OS — Migration 0007: Accountability, Reviews, XP & 4 Separate Measurement Systems (MySQL 8.4.3)

CREATE TABLE missed_commitments (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  planned_description VARCHAR(255) NOT NULL,
  actual_description VARCHAR(255) NOT NULL,
  reason_category VARCHAR(40) NOT NULL,
  written_explanation TEXT NOT NULL,
  underlying_cause TEXT NOT NULL,
  is_avoidable TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  KEY idx_missed_user_date (user_id, local_date),
  CONSTRAINT fk_missed_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_missed_cat CHECK (reason_category IN ('unclear_task', 'poor_planning', 'distraction', 'avoidance', 'unrealistic_capacity', 'missing_skill', 'external_obligation', 'illness', 'emergency'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE corrective_actions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  missed_commitment_id CHAR(36) NULL,
  pattern_key VARCHAR(64) NULL,
  action_text TEXT NOT NULL,
  due_date DATE NOT NULL,
  success_evidence VARCHAR(255) NOT NULL,
  review_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  recurrence_count INT NOT NULL DEFAULT 1,
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_corr_act_user_status (user_id, status, review_date),
  CONSTRAINT fk_corr_act_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_corr_act_missed FOREIGN KEY (missed_commitment_id) REFERENCES missed_commitments(id) ON DELETE SET NULL,
  CONSTRAINT chk_corr_act_status CHECK (status IN ('open', 'completed', 'recurring_issue'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE distraction_logs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  trigger_source VARCHAR(80) NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 0,
  context_note TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_distract_user_date (user_id, local_date),
  CONSTRAINT fk_distract_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_distract_mins CHECK (duration_minutes >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reviews (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  period_type VARCHAR(16) NOT NULL,
  period_key VARCHAR(24) NOT NULL,
  answers_json JSON NOT NULL,
  summary_note TEXT NULL,
  completed_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_reviews_user_period (user_id, period_type, period_key),
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_reviews_type CHECK (period_type IN ('daily', 'weekly', 'monthly', 'quarterly', 'annual'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE xp_ledger (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  delta_xp INT NOT NULL,
  source_type VARCHAR(40) NOT NULL,
  source_id CHAR(36) NULL,
  note VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_xp_user_date (user_id, local_date),
  CONSTRAINT fk_xp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE separate_measurements (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  system_type VARCHAR(24) NOT NULL,
  metric_label VARCHAR(120) NOT NULL,
  metric_value VARCHAR(120) NOT NULL,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_sep_meas_user_date (user_id, local_date, system_type),
  CONSTRAINT fk_sep_meas_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_sep_meas_sys CHECK (system_type IN ('outcomes', 'behaviour', 'quality', 'reflections'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
