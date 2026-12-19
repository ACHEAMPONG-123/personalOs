-- Personal OS — Migration 0005: Personal Modules (MySQL 8.4.3 / InnoDB)
-- M07 Faith & Bible Study | M08 General Reading & Archive | M09 Academics (BSc ICT)
-- M10 SW / WordPress / Design / Content | M11 Business & Dual-Currency Finance
-- Zero high-paying client threshold; zero 20-page targets; immutable FX metadata.

-- M07: Faith & Bible Study (KJV)
CREATE TABLE bible_books (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  book_name VARCHAR(64) NOT NULL,
  total_chapters INT NOT NULL,
  week_start_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_bible_books_user (user_id, status, week_start_date),
  CONSTRAINT fk_bible_books_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_bible_chapters CHECK (total_chapters BETWEEN 1 AND 150),
  CONSTRAINT chk_bible_status CHECK (status IN ('active', 'completed', 'paused'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE bible_study_chapters (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  bible_book_id CHAR(36) NOT NULL,
  chapter_number INT NOT NULL,
  local_date DATE NOT NULL,
  prayer_started TINYINT(1) NOT NULL DEFAULT 0,
  prayer_ended TINYINT(1) NOT NULL DEFAULT 0,
  observations TEXT NOT NULL,
  interpretations TEXT NOT NULL,
  lessons TEXT NOT NULL,
  practical_application TEXT NOT NULL,
  questions TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_bible_chapter (bible_book_id, chapter_number),
  KEY idx_bible_ch_user_date (user_id, local_date),
  CONSTRAINT fk_bible_ch_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_bible_ch_book FOREIGN KEY (bible_book_id) REFERENCES bible_books(id) ON DELETE CASCADE,
  CONSTRAINT chk_bible_ch_num CHECK (chapter_number >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE bible_difficult_passages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  bible_book_id CHAR(36) NOT NULL,
  reference_text VARCHAR(80) NOT NULL,
  question_text TEXT NOT NULL,
  source_notes TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_bible_diff_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_bible_diff_book FOREIGN KEY (bible_book_id) REFERENCES bible_books(id) ON DELETE CASCADE,
  CONSTRAINT chk_bible_diff_status CHECK (status IN ('open', 'researched', 'resolved'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- M08: General Reading & Permanent Knowledge Archive (30 pages/day target)
CREATE TABLE books (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(200) NOT NULL,
  author VARCHAR(160) NOT NULL,
  format VARCHAR(20) NOT NULL,
  total_pages INT NULL,
  total_chapters INT NULL,
  total_audio_minutes INT NULL,
  pages_completed INT NOT NULL DEFAULT 0,
  chapters_completed INT NOT NULL DEFAULT 0,
  audio_minutes_completed INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'reading',
  central_idea_reflection TEXT NULL,
  final_summary TEXT NULL,
  rating_usefulness INT NULL,
  rating_relevance INT NULL,
  rating_quality INT NULL,
  rating_impact INT NULL,
  rating_overall INT NULL,
  last_revisited_at DATE NULL,
  started_at DATE NOT NULL,
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_books_user_status (user_id, status),
  FULLTEXT KEY ft_books_archive (title, author, central_idea_reflection, final_summary),
  CONSTRAINT fk_books_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_books_format CHECK (format IN ('physical', 'digital', 'pdf', 'audiobook')),
  CONSTRAINT chk_books_status CHECK (status IN ('reading', 'completed', 'paused'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reading_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  book_id CHAR(36) NOT NULL,
  local_date DATE NOT NULL,
  pages_read INT NOT NULL DEFAULT 0,
  duration_minutes INT NOT NULL DEFAULT 0,
  audio_timestamp_note VARCHAR(120) NULL,
  chapter_notes TEXT NULL,
  difficult_concepts TEXT NULL,
  reflection TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_reading_sessions_user_date (user_id, local_date),
  CONSTRAINT fk_rs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_rs_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  CONSTRAINT chk_rs_nonneg CHECK (pages_read >= 0 AND duration_minutes >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE book_lessons (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  book_id CHAR(36) NOT NULL,
  lesson_text TEXT NOT NULL,
  practical_action TEXT NOT NULL,
  action_applied TINYINT(1) NOT NULL DEFAULT 0,
  last_revisited_at DATE NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_book_lessons_book (book_id),
  FULLTEXT KEY ft_book_lessons (lesson_text, practical_action),
  CONSTRAINT fk_bl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_bl_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- M09: Academics (BSc ICT — strictly configurable grading scale)
CREATE TABLE grading_scales (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_gs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE grading_scale_bands (
  id CHAR(36) NOT NULL PRIMARY KEY,
  scale_id CHAR(36) NOT NULL,
  letter_grade VARCHAR(8) NOT NULL,
  min_percentage DECIMAL(6,2) NOT NULL,
  max_percentage DECIMAL(6,2) NOT NULL,
  grade_point DECIMAL(5,3) NOT NULL,
  sort_order INT NOT NULL,
  CONSTRAINT fk_gsb_scale FOREIGN KEY (scale_id) REFERENCES grading_scales(id) ON DELETE CASCADE,
  CONSTRAINT chk_gsb_range CHECK (max_percentage >= min_percentage AND grade_point >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE academic_semesters (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  academic_year VARCHAR(20) NOT NULL,
  semester_name VARCHAR(60) NOT NULL,
  target_gpa DECIMAL(4,2) NOT NULL DEFAULT 3.60,
  is_current TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_acad_sem_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE courses (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  semester_id CHAR(36) NOT NULL,
  course_code VARCHAR(24) NOT NULL,
  title VARCHAR(160) NOT NULL,
  credit_hours DECIMAL(5,2) NOT NULL,
  lecturer VARCHAR(120) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL,
  KEY idx_courses_sem (semester_id),
  CONSTRAINT fk_courses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_courses_sem FOREIGN KEY (semester_id) REFERENCES academic_semesters(id) ON DELETE CASCADE,
  CONSTRAINT chk_courses_credits CHECK (credit_hours > 0),
  CONSTRAINT chk_courses_status CHECK (status IN ('active', 'completed', 'dropped'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE assessments (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  course_id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  category VARCHAR(32) NOT NULL,
  weight_percent DECIMAL(6,2) NOT NULL,
  max_score DECIMAL(8,2) NOT NULL DEFAULT 100.00,
  earned_score DECIMAL(8,2) NULL,
  due_date DATE NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_assessments_course (course_id),
  CONSTRAINT fk_assess_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_assess_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT chk_assess_weight CHECK (weight_percent > 0 AND weight_percent <= 100),
  CONSTRAINT chk_assess_category CHECK (category IN ('assignment', 'quiz', 'test', 'project', 'presentation', 'exam'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- M10: Software, WordPress, Design & Content Pipeline
CREATE TABLE dev_projects (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  project_type VARCHAR(24) NOT NULL,
  work_classification VARCHAR(24) NOT NULL,
  name VARCHAR(160) NOT NULL,
  local_path_or_url VARCHAR(255) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  completion_checklist_json JSON NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_dev_proj_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_dev_proj_type CHECK (project_type IN ('software', 'wordpress', 'design')),
  CONSTRAINT chk_dev_proj_class CHECK (work_classification IN ('learning', 'deliverable', 'client'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE content_drafts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  source_book_id CHAR(36) NULL,
  source_lesson_id CHAR(36) NULL,
  title VARCHAR(180) NOT NULL,
  format VARCHAR(32) NOT NULL,
  platform VARCHAR(32) NOT NULL DEFAULT 'WhatsApp',
  tradition_tag VARCHAR(40) NULL,
  body_text TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  drafted_date DATE NOT NULL,
  published_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_content_user_status (user_id, status, drafted_date),
  CONSTRAINT fk_content_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_content_book FOREIGN KEY (source_book_id) REFERENCES books(id) ON DELETE SET NULL,
  CONSTRAINT fk_content_lesson FOREIGN KEY (source_lesson_id) REFERENCES book_lessons(id) ON DELETE SET NULL,
  CONSTRAINT chk_content_status CHECK (status IN ('idea', 'draft', 'under_review', 'approved', 'published'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- M11: Business & Dual-Currency Finance (GHS + USD; ZERO high-paying client threshold)
CREATE TABLE crm_clients (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  contact_info VARCHAR(200) NULL,
  stage VARCHAR(24) NOT NULL DEFAULT 'prospecting',
  is_paying_client TINYINT(1) NOT NULL DEFAULT 0,
  first_paid_at DATETIME(3) NULL,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_crm_user_stage (user_id, stage),
  CONSTRAINT fk_crm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_crm_stage CHECK (stage IN ('prospecting', 'qualified_lead', 'proposal', 'agreement', 'paying', 'delivered', 'retained', 'lost'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoices (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  invoice_number VARCHAR(40) NOT NULL,
  title VARCHAR(180) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_original DECIMAL(14,2) NOT NULL,
  fx_rate_to_usd DECIMAL(12,6) NOT NULL,
  fx_date DATE NOT NULL,
  fx_source VARCHAR(80) NOT NULL,
  amount_usd DECIMAL(14,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'sent',
  issued_date DATE NOT NULL,
  due_date DATE NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_invoice_num (user_id, invoice_number),
  CONSTRAINT fk_inv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_inv_client FOREIGN KEY (client_id) REFERENCES crm_clients(id) ON DELETE RESTRICT,
  CONSTRAINT chk_inv_currency CHECK (currency IN ('GHS', 'USD')),
  CONSTRAINT chk_inv_amt CHECK (amount_original > 0 AND fx_rate_to_usd > 0),
  CONSTRAINT chk_inv_status CHECK (status IN ('draft', 'sent', 'partial', 'paid', 'void'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE finance_transactions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  client_id CHAR(36) NULL,
  invoice_id CHAR(36) NULL,
  entry_type VARCHAR(24) NOT NULL,
  scope VARCHAR(16) NOT NULL,
  category VARCHAR(64) NOT NULL,
  description VARCHAR(255) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_original DECIMAL(14,2) NOT NULL,
  fx_rate_to_usd DECIMAL(12,6) NOT NULL,
  fx_date DATE NOT NULL,
  fx_source VARCHAR(80) NOT NULL,
  amount_usd DECIMAL(14,2) NOT NULL,
  transaction_date DATE NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_fin_tx_user_date (user_id, transaction_date, entry_type),
  CONSTRAINT fk_fin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fin_client FOREIGN KEY (client_id) REFERENCES crm_clients(id) ON DELETE SET NULL,
  CONSTRAINT fk_fin_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE SET NULL,
  CONSTRAINT chk_fin_type CHECK (entry_type IN ('revenue', 'expense', 'personal_income', 'debt_incurred', 'debt_repayment', 'savings')),
  CONSTRAINT chk_fin_scope CHECK (scope IN ('business', 'personal')),
  CONSTRAINT chk_fin_currency CHECK (currency IN ('GHS', 'USD')),
  CONSTRAINT chk_fin_amt CHECK (amount_original >= 0 AND fx_rate_to_usd > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
