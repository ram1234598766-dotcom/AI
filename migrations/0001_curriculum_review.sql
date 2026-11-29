-- Durable curriculum review records and append-only audit events.
-- Provision a separate D1 database and binding before applying this migration.

CREATE TABLE IF NOT EXISTS curriculum_review_documents (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 300),
  source_url TEXT NOT NULL CHECK (
    source_url = 'https://cbseacademic.nic.in'
    OR source_url GLOB 'https://cbseacademic.nic.in/*'
    OR source_url GLOB 'https://*.cbseacademic.nic.in/*'
    OR source_url = 'https://cbse.gov.in'
    OR source_url GLOB 'https://cbse.gov.in/*'
    OR source_url GLOB 'https://*.cbse.gov.in/*'
    OR source_url = 'https://ncert.nic.in'
    OR source_url GLOB 'https://ncert.nic.in/*'
    OR source_url GLOB 'https://*.ncert.nic.in/*'
  ),
  academic_session TEXT NOT NULL CHECK (
    length(academic_session) = 7
    AND substr(academic_session, 5, 1) = '–'
    AND substr(academic_session, 1, 4) GLOB '[0-9][0-9][0-9][0-9]'
    AND substr(academic_session, 6, 2) GLOB '[0-9][0-9]'
  ),
  document_type TEXT NOT NULL CHECK (
    document_type IN ('curriculum', 'textbook', 'circular', 'sample_paper', 'marking_scheme', 'assessment')
  ),
  verification_status TEXT NOT NULL DEFAULT 'detected' CHECK (
    verification_status IN (
      'detected', 'retrieved', 'extracted', 'extraction_failed',
      'awaiting_validation', 'validated', 'awaiting_approval',
      'approved', 'published', 'rejected', 'archived'
    )
  ),
  final_url TEXT CHECK (
    final_url IS NULL OR (
      final_url = 'https://cbseacademic.nic.in'
      OR final_url GLOB 'https://cbseacademic.nic.in/*'
      OR final_url GLOB 'https://*.cbseacademic.nic.in/*'
      OR final_url = 'https://cbse.gov.in'
      OR final_url GLOB 'https://cbse.gov.in/*'
      OR final_url GLOB 'https://*.cbse.gov.in/*'
      OR final_url = 'https://ncert.nic.in'
      OR final_url GLOB 'https://ncert.nic.in/*'
      OR final_url GLOB 'https://*.ncert.nic.in/*'
    )
  ),
  retrieved_at TEXT,
  content_sha256 TEXT CHECK (content_sha256 IS NULL OR (
    length(content_sha256) = 64 AND content_sha256 NOT GLOB '*[^0-9a-fA-F]*'
  )),
  byte_length INTEGER CHECK (byte_length IS NULL OR byte_length BETWEEN 1 AND 26214400),
  content_type TEXT CHECK (content_type IS NULL OR content_type IN ('application/pdf', 'text/plain')),
  extraction_method TEXT CHECK (extraction_method IS NULL OR extraction_method IN ('pdfjs_text_layer', 'plain_text')),
  extraction_page_count INTEGER CHECK (extraction_page_count IS NULL OR extraction_page_count > 0),
  extraction_text_pages INTEGER CHECK (extraction_text_pages IS NULL OR extraction_text_pages >= 0),
  extraction_no_text_pages INTEGER CHECK (extraction_no_text_pages IS NULL OR extraction_no_text_pages >= 0),
  extraction_status TEXT CHECK (extraction_status IS NULL OR extraction_status IN ('complete', 'partial')),
  extraction_review_flags_json TEXT CHECK (
    extraction_review_flags_json IS NULL OR (
      json_valid(extraction_review_flags_json)
      AND json_type(extraction_review_flags_json) = 'array'
    )
  ),
  extraction_error TEXT CHECK (extraction_error IS NULL OR length(trim(extraction_error)) BETWEEN 1 AND 2000),
  reviewer_id TEXT,
  approved_by TEXT,
  published_by TEXT,
  published_at TEXT,
  rejection_reason TEXT CHECK (rejection_reason IS NULL OR length(trim(rejection_reason)) BETWEEN 1 AND 2000),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    verification_status IN ('detected', 'archived')
    OR (
      final_url IS NOT NULL AND retrieved_at IS NOT NULL AND content_sha256 IS NOT NULL
      AND byte_length IS NOT NULL AND content_type IS NOT NULL
    )
  ),
  CHECK (
    verification_status NOT IN ('awaiting_validation', 'validated', 'awaiting_approval', 'approved', 'published')
    OR (
      extraction_method IS NOT NULL AND extraction_page_count IS NOT NULL
      AND extraction_text_pages IS NOT NULL AND extraction_no_text_pages IS NOT NULL
      AND extraction_status = 'complete'
    )
  ),
  CHECK (
    extraction_page_count IS NULL
    OR extraction_text_pages + extraction_no_text_pages = extraction_page_count
  ),
  CHECK (extraction_status <> 'complete' OR extraction_no_text_pages = 0),
  CHECK (
    extraction_status <> 'partial'
    OR (
      extraction_review_flags_json IS NOT NULL
      AND json_array_length(extraction_review_flags_json) > 0
    )
  ),
  CHECK (
    verification_status NOT IN ('validated', 'awaiting_approval', 'approved', 'published')
    OR reviewer_id IS NOT NULL
  ),
  CHECK (verification_status NOT IN ('approved', 'published') OR approved_by IS NOT NULL),
  CHECK (
    verification_status <> 'published'
    OR (published_by IS NOT NULL AND published_at IS NOT NULL)
  ),
  CHECK (verification_status <> 'extraction_failed' OR extraction_error IS NOT NULL),
  CHECK (verification_status <> 'rejected' OR rejection_reason IS NOT NULL),
  CHECK (verification_status <> 'archived' OR archived_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_review_status_updated
  ON curriculum_review_documents (verification_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_curriculum_review_hash
  ON curriculum_review_documents (content_sha256);
CREATE INDEX IF NOT EXISTS idx_curriculum_review_source
  ON curriculum_review_documents (source_url);

CREATE TABLE IF NOT EXISTS curriculum_review_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  document_id TEXT NOT NULL REFERENCES curriculum_review_documents(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (
    action IN (
      'detected', 'retrieve', 'extract', 'extraction_failed',
      'submit_for_validation', 'validate', 'request_reprocessing',
      'submit_for_approval', 'approve', 'reject', 'publish', 'archive'
    )
  ),
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 200),
  actor_role TEXT NOT NULL CHECK (actor_role IN ('system', 'reviewer', 'administrator')),
  from_status TEXT CHECK (from_status IS NULL OR from_status IN (
    'detected', 'retrieved', 'extracted', 'extraction_failed',
    'awaiting_validation', 'validated', 'awaiting_approval',
    'approved', 'published', 'rejected', 'archived'
  )),
  to_status TEXT NOT NULL CHECK (
    to_status IN (
      'detected', 'retrieved', 'extracted', 'extraction_failed',
      'awaiting_validation', 'validated', 'awaiting_approval',
      'approved', 'published', 'rejected', 'archived'
    )
  ),
  occurred_at TEXT NOT NULL,
  note TEXT CHECK (note IS NULL OR length(trim(note)) BETWEEN 1 AND 2000),
  CHECK (
    (action = 'detected' AND from_status IS NULL AND to_status = 'detected')
    OR (action <> 'detected' AND from_status IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_curriculum_review_events_document_time
  ON curriculum_review_events (document_id, occurred_at, event_id);
CREATE INDEX IF NOT EXISTS idx_curriculum_review_events_actor_time
  ON curriculum_review_events (actor_id, occurred_at DESC);

CREATE TRIGGER IF NOT EXISTS curriculum_review_events_state_match
BEFORE INSERT ON curriculum_review_events
WHEN
  (SELECT verification_status FROM curriculum_review_documents WHERE id = NEW.document_id) IS NOT NEW.to_status
  OR (
    NEW.action = 'detected'
    AND (
      NEW.from_status IS NOT NULL
      OR EXISTS (SELECT 1 FROM curriculum_review_events WHERE document_id = NEW.document_id)
    )
  )
  OR (
    NEW.action <> 'detected'
    AND (
      NEW.from_status IS NULL
      OR (
        SELECT to_status
        FROM curriculum_review_events
        WHERE document_id = NEW.document_id
        ORDER BY rowid DESC
        LIMIT 1
      ) IS NOT NEW.from_status
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'curriculum review event does not match the document state');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_review_events_no_update
BEFORE UPDATE ON curriculum_review_events
BEGIN
  SELECT RAISE(ABORT, 'curriculum review audit events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_review_events_no_delete
BEFORE DELETE ON curriculum_review_events
BEGIN
  SELECT RAISE(ABORT, 'curriculum review audit events are append-only');
END;
