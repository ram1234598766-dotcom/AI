-- Immutable curriculum snapshots and append-only publication history.
-- A rollback is a new event pointing at a previously published version; no
-- prior version or event is overwritten or deleted.

CREATE TABLE IF NOT EXISTS curriculum_versions (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) BETWEEN 1 AND 200),
  curriculum_key TEXT NOT NULL CHECK (length(trim(curriculum_key)) BETWEEN 1 AND 200),
  version_json TEXT NOT NULL CHECK (
    json_valid(version_json)
    AND json_type(version_json) = 'object'
  ),
  snapshot_sha256 TEXT NOT NULL CHECK (
    length(snapshot_sha256) = 64
    AND snapshot_sha256 NOT GLOB '*[^0-9a-fA-F]*'
  ),
  source_document_count INTEGER NOT NULL CHECK (source_document_count BETWEEN 1 AND 100),
  created_at TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  approved_by TEXT NOT NULL CHECK (length(trim(approved_by)) BETWEEN 1 AND 200),
  UNIQUE (curriculum_key, id),
  UNIQUE (curriculum_key, snapshot_sha256),
  CHECK (json_extract(version_json, '$.id') = id),
  CHECK (json_extract(version_json, '$.curriculumKey') = curriculum_key),
  CHECK (json_extract(version_json, '$.snapshotSha256') = snapshot_sha256),
  CHECK (json_extract(version_json, '$.approvedBy') = approved_by)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_versions_key_created
  ON curriculum_versions (curriculum_key, created_at DESC);

CREATE TABLE IF NOT EXISTS curriculum_version_sources (
  curriculum_key TEXT NOT NULL,
  version_id TEXT NOT NULL,
  document_id TEXT NOT NULL REFERENCES curriculum_review_documents(id) ON DELETE RESTRICT,
  source_references_json TEXT NOT NULL CHECK (
    json_valid(source_references_json)
    AND json_type(source_references_json) = 'array'
    AND json_array_length(source_references_json) > 0
  ),
  PRIMARY KEY (version_id, document_id),
  FOREIGN KEY (curriculum_key, version_id)
    REFERENCES curriculum_versions(curriculum_key, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_curriculum_version_sources_document
  ON curriculum_version_sources (document_id, version_id);

CREATE TRIGGER IF NOT EXISTS curriculum_version_sources_approved_document
BEFORE INSERT ON curriculum_version_sources
WHEN
  (SELECT verification_status
   FROM curriculum_review_documents
   WHERE id = NEW.document_id) NOT IN ('approved', 'published')
  OR (
    SELECT extraction_page_count
    FROM curriculum_review_documents
    WHERE id = NEW.document_id
  ) IS NULL
  OR EXISTS (
    SELECT 1
    FROM json_each(NEW.source_references_json) AS reference
    WHERE
      json_type(reference.value, '$.pageNumber') IS NOT 'integer'
      OR json_extract(reference.value, '$.pageNumber') < 1
      OR json_extract(reference.value, '$.pageNumber') > (
        SELECT extraction_page_count
        FROM curriculum_review_documents
        WHERE id = NEW.document_id
      )
  )
BEGIN
  SELECT RAISE(ABORT, 'curriculum version source document or page reference is not approved');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_versions_no_update
BEFORE UPDATE ON curriculum_versions
BEGIN
  SELECT RAISE(ABORT, 'curriculum version snapshots are immutable');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_versions_no_delete
BEFORE DELETE ON curriculum_versions
BEGIN
  SELECT RAISE(ABORT, 'curriculum version snapshots are immutable');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_version_sources_no_update
BEFORE UPDATE ON curriculum_version_sources
BEGIN
  SELECT RAISE(ABORT, 'curriculum version provenance is immutable');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_version_sources_no_delete
BEFORE DELETE ON curriculum_version_sources
BEGIN
  SELECT RAISE(ABORT, 'curriculum version provenance is immutable');
END;

CREATE TABLE IF NOT EXISTS curriculum_publication_events (
  event_id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(event_id)) BETWEEN 1 AND 200),
  curriculum_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('publish', 'rollback')),
  version_id TEXT NOT NULL,
  previous_version_id TEXT,
  actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) BETWEEN 1 AND 200),
  actor_role TEXT NOT NULL CHECK (actor_role = 'administrator'),
  occurred_at TEXT NOT NULL,
  note TEXT CHECK (note IS NULL OR length(trim(note)) BETWEEN 1 AND 2000),
  FOREIGN KEY (curriculum_key, version_id)
    REFERENCES curriculum_versions(curriculum_key, id) ON DELETE RESTRICT,
  FOREIGN KEY (curriculum_key, previous_version_id)
    REFERENCES curriculum_versions(curriculum_key, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_curriculum_publication_events_key_time
  ON curriculum_publication_events (curriculum_key, occurred_at, event_id);
CREATE INDEX IF NOT EXISTS idx_curriculum_publication_events_version
  ON curriculum_publication_events (curriculum_key, version_id, rowid);

CREATE TRIGGER IF NOT EXISTS curriculum_publication_events_validate
BEFORE INSERT ON curriculum_publication_events
WHEN
  NEW.previous_version_id IS (
    SELECT version_id
    FROM curriculum_publication_events
    WHERE curriculum_key = NEW.curriculum_key
    ORDER BY rowid DESC
    LIMIT 1
  ) = 0
  OR NEW.previous_version_id IS NOT (
    SELECT version_id
    FROM curriculum_publication_events
    WHERE curriculum_key = NEW.curriculum_key
    ORDER BY rowid DESC
    LIMIT 1
  )
  OR (
    NEW.action = 'publish'
    AND EXISTS (
      SELECT 1
      FROM curriculum_publication_events
      WHERE curriculum_key = NEW.curriculum_key
        AND version_id = NEW.version_id
    )
  )
  OR (
    NEW.action = 'rollback'
    AND NOT EXISTS (
      SELECT 1
      FROM curriculum_publication_events
      WHERE curriculum_key = NEW.curriculum_key
        AND version_id = NEW.version_id
    )
  )
  OR (
    SELECT approved_by
    FROM curriculum_versions
    WHERE id = NEW.version_id
      AND curriculum_key = NEW.curriculum_key
  ) IS NULL
  OR (
    SELECT COUNT(*)
    FROM curriculum_version_sources
    WHERE version_id = NEW.version_id
      AND curriculum_key = NEW.curriculum_key
  ) <> (
    SELECT source_document_count
    FROM curriculum_versions
    WHERE id = NEW.version_id
      AND curriculum_key = NEW.curriculum_key
  )
  OR (
    SELECT COUNT(*)
    FROM curriculum_versions
    WHERE id = NEW.version_id
      AND curriculum_key = NEW.curriculum_key
  ) <> 1
BEGIN
  SELECT RAISE(ABORT, 'curriculum publication event is not a valid publish or rollback');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_publication_events_no_update
BEFORE UPDATE ON curriculum_publication_events
BEGIN
  SELECT RAISE(ABORT, 'curriculum publication history is append-only');
END;

CREATE TRIGGER IF NOT EXISTS curriculum_publication_events_no_delete
BEFORE DELETE ON curriculum_publication_events
BEGIN
  SELECT RAISE(ABORT, 'curriculum publication history is append-only');
END;
