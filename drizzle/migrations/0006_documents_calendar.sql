-- Personal OS — Migration 0006: Local PDF Pipeline & Google Calendar Offline Queue (MySQL 8.4.3 / InnoDB)

-- M12: Local PDF & Document Library
CREATE TABLE documents (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(200) NOT NULL,
  author VARCHAR(160) NULL,
  source_label VARCHAR(160) NULL,
  category VARCHAR(64) NOT NULL,
  tags_json JSON NULL,
  notes TEXT NULL,
  original_filename VARCHAR(255) NOT NULL,
  stored_filename VARCHAR(64) NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  sha256_hash CHAR(64) NOT NULL,
  page_count INT NOT NULL DEFAULT 0,
  extraction_status VARCHAR(24) NOT NULL DEFAULT 'pending',
  ocr_status VARCHAR(24) NOT NULL DEFAULT 'not_needed',
  is_scanned_pdf TINYINT(1) NOT NULL DEFAULT 0,
  linked_entity_type VARCHAR(40) NULL,
  linked_entity_id CHAR(36) NULL,
  uploaded_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_docs_user_cat (user_id, category, uploaded_at),
  KEY idx_docs_sha (user_id, sha256_hash),
  CONSTRAINT fk_docs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_docs_extract CHECK (extraction_status IN ('pending', 'extracted', 'partial', 'failed')),
  CONSTRAINT chk_docs_ocr CHECK (ocr_status IN ('not_needed', 'pending', 'completed', 'unavailable', 'failed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE document_pages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  document_id CHAR(36) NOT NULL,
  page_number INT NOT NULL,
  extraction_source VARCHAR(16) NOT NULL DEFAULT 'text',
  needs_ocr TINYINT(1) NOT NULL DEFAULT 0,
  is_uncertain TINYINT(1) NOT NULL DEFAULT 0,
  text_content MEDIUMTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_doc_page (document_id, page_number),
  FULLTEXT KEY ft_doc_page_text (text_content),
  CONSTRAINT fk_doc_pages_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_doc_pages_doc FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  CONSTRAINT chk_doc_page_num CHECK (page_number >= 1),
  CONSTRAINT chk_doc_page_src CHECK (extraction_source IN ('text', 'ocr', 'none'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- M13: Google Calendar OAuth & Local-First Offline Queue
CREATE TABLE google_calendar_connections (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  google_email VARCHAR(191) NULL,
  dedicated_calendar_id VARCHAR(191) NULL,
  primary_sync_token VARCHAR(255) NULL,
  dedicated_sync_token VARCHAR(255) NULL,
  encrypted_tokens_blob TEXT NOT NULL,
  scope_granted TEXT NOT NULL,
  last_sync_at DATETIME(3) NULL,
  last_error TEXT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'connected',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_gcal_conn_user (user_id),
  CONSTRAINT fk_gcal_conn_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_gcal_status CHECK (status IN ('connected', 'auth_error', 'disconnected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE calendar_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  ownership VARCHAR(24) NOT NULL DEFAULT 'personal_os',
  google_calendar_id VARCHAR(191) NULL,
  google_event_id VARCHAR(191) NULL,
  ical_uid VARCHAR(191) NOT NULL,
  remote_etag VARCHAR(120) NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  start_utc DATETIME(3) NOT NULL,
  end_utc DATETIME(3) NOT NULL,
  local_date DATE NOT NULL,
  sync_state VARCHAR(24) NOT NULL DEFAULT 'pending',
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  conflict_remote_json JSON NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_cal_ical_uid (user_id, ical_uid),
  KEY idx_cal_user_date (user_id, local_date),
  KEY idx_cal_sync_state (user_id, sync_state),
  CONSTRAINT fk_cal_events_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_cal_ownership CHECK (ownership IN ('personal_os', 'external_busy')),
  CONSTRAINT chk_cal_sync_state CHECK (sync_state IN ('pending', 'synced', 'conflict', 'error', 'local_only'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE calendar_sync_queue (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  calendar_event_id CHAR(36) NOT NULL,
  operation_id CHAR(36) NOT NULL,
  action_type VARCHAR(16) NOT NULL,
  payload_json JSON NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  next_retry_at DATETIME(3) NULL,
  last_error TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_cal_queue_op (user_id, operation_id),
  KEY idx_cal_queue_pending (user_id, status, next_retry_at),
  CONSTRAINT fk_cal_q_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_cal_q_event FOREIGN KEY (calendar_event_id) REFERENCES calendar_events(id) ON DELETE CASCADE,
  CONSTRAINT chk_cal_q_action CHECK (action_type IN ('upsert', 'delete')),
  CONSTRAINT chk_cal_q_status CHECK (status IN ('pending', 'syncing', 'synced', 'conflict', 'error'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
