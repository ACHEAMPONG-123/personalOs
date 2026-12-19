-- Personal OS — Migration 0004: Offline Sync Operations & Conflict Resolution (MySQL 8.4.3 / InnoDB)
-- Implements REQ-028: stable operationId UUID idempotency, optimistic version checks,
-- explicit sync_conflicts records (never silent overwrite).

CREATE TABLE sync_operations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  operation_id CHAR(36) NOT NULL,
  device_id VARCHAR(80) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  mutation_type VARCHAR(16) NOT NULL,
  base_version INT NULL,
  client_created_at_utc DATETIME(3) NOT NULL,
  status VARCHAR(24) NOT NULL,
  response_json JSON NULL,
  processed_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_sync_op_user_opid (user_id, operation_id),
  KEY idx_sync_op_user_processed (user_id, processed_at),
  CONSTRAINT fk_sync_op_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_sync_op_mutation CHECK (mutation_type IN ('create', 'update', 'void')),
  CONSTRAINT chk_sync_op_status CHECK (status IN ('synced', 'conflict', 'rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sync_conflicts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  operation_id CHAR(36) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  base_version INT NULL,
  server_version INT NOT NULL,
  client_payload_json JSON NOT NULL,
  server_snapshot_json JSON NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  resolution_choice VARCHAR(32) NULL,
  resolved_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_sync_conflicts_user_status (user_id, status, created_at),
  CONSTRAINT fk_sync_conflicts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_sync_conflict_status CHECK (status IN ('open', 'resolved')),
  CONSTRAINT chk_sync_conflict_choice CHECK (resolution_choice IS NULL OR resolution_choice IN ('keep_server', 'apply_client', 'merge'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
