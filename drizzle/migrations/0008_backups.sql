-- Personal OS — Migration 0008: Backup & Restore Verification Audit (MySQL 8.4.3)

CREATE TABLE backup_runs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NULL,
  backup_tier VARCHAR(16) NOT NULL,
  bundle_path VARCHAR(255) NOT NULL,
  manifest_sha256 CHAR(64) NOT NULL,
  total_bytes BIGINT NOT NULL,
  external_copy_status VARCHAR(24) NOT NULL DEFAULT 'not_attached',
  restore_verified_at DATETIME(3) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'succeeded',
  error_message TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_backup_runs_created (created_at),
  CONSTRAINT fk_backup_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_backup_tier CHECK (backup_tier IN ('daily', 'weekly', 'monthly', 'manual')),
  CONSTRAINT chk_backup_status CHECK (status IN ('succeeded', 'failed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
