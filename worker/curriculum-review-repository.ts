import {
  curriculumReviewRecordSchema,
  type CurriculumReviewRecord,
  type CurriculumReviewEvent,
} from "../src/domain/curriculum-review";

export type CurriculumReviewPersistenceErrorCode =
  | "invalid_record"
  | "invalid_transition"
  | "write_conflict"
  | "write_failed";

export class CurriculumReviewPersistenceError extends Error {
  constructor(
    public readonly code: CurriculumReviewPersistenceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CurriculumReviewPersistenceError";
  }
}

type DbValue = string | number | null;

function toDatabaseColumns(record: CurriculumReviewRecord): DbValue[] {
  const { document, retrieval, extraction } = record;
  return [
    document.id,
    document.title,
    document.sourceUrl,
    document.academicSession,
    document.documentType,
    record.verificationStatus,
    retrieval?.finalUrl ?? null,
    retrieval?.retrievedAt ?? null,
    retrieval?.contentSha256 ?? null,
    retrieval?.byteLength ?? null,
    retrieval?.contentType ?? null,
    extraction?.extractionMethod ?? null,
    extraction?.pageCount ?? null,
    extraction?.textPageCount ?? null,
    extraction?.noTextLayerPageCount ?? null,
    extraction?.extractionStatus ?? null,
    extraction ? JSON.stringify(extraction.reviewFlags) : null,
    record.extractionError ?? null,
    record.reviewerId ?? null,
    record.approvedBy ?? null,
    record.publishedBy ?? null,
    record.publishedAt ?? null,
    record.rejectionReason ?? null,
    record.archivedAt ?? null,
    record.createdAt,
    record.updatedAt,
  ];
}

function eventValues(event: CurriculumReviewEvent, documentId: string): DbValue[] {
  return [
    event.eventId,
    documentId,
    event.action,
    event.actorId,
    event.actorRole,
    event.fromStatus,
    event.toStatus,
    event.occurredAt,
    event.note ?? null,
  ];
}

const insertDocumentSql = "INSERT INTO curriculum_review_documents (" +
  "id,title,source_url,academic_session,document_type,verification_status," +
  "final_url,retrieved_at,content_sha256,byte_length,content_type," +
  "extraction_method,extraction_page_count,extraction_text_pages," +
  "extraction_no_text_pages,extraction_status,extraction_review_flags_json," +
  "extraction_error,reviewer_id,approved_by,published_by,published_at," +
  "rejection_reason,archived_at,created_at,updated_at" +
  ") VALUES (" + Array.from({ length: 26 }, () => "?").join(",") + ")";

const insertEventSql = "INSERT INTO curriculum_review_events (" +
  "event_id,document_id,action,actor_id,actor_role,from_status,to_status,occurred_at,note" +
  ") VALUES (?,?,?,?,?,?,?,?,?)";

const updateDocumentSql = "UPDATE curriculum_review_documents SET " +
  "title=?,source_url=?,academic_session=?,document_type=?,verification_status=?," +
  "final_url=?,retrieved_at=?,content_sha256=?,byte_length=?,content_type=?," +
  "extraction_method=?,extraction_page_count=?,extraction_text_pages=?," +
  "extraction_no_text_pages=?,extraction_status=?,extraction_review_flags_json=?," +
  "extraction_error=?,reviewer_id=?,approved_by=?,published_by=?,published_at=?," +
  "rejection_reason=?,archived_at=?,updated_at=? " +
  "WHERE id=? AND verification_status=? AND updated_at=?";

function validateRecord(record: CurriculumReviewRecord): CurriculumReviewRecord {
  const parsed = curriculumReviewRecordSchema.safeParse(record);
  if (!parsed.success) {
    throw new CurriculumReviewPersistenceError(
      "invalid_record",
      "The curriculum review record failed schema validation.",
    );
  }
  return parsed.data;
}

function isOneChange(result: D1Result): boolean {
  return result.success && result.meta.changes === 1;
}

/**
 * Inserts the detected document and its first audit event in one transactional
 * D1 batch. If the audit insert fails, D1 rolls back the document insert.
 */
export async function persistNewCurriculumReviewRecord(
  db: D1Database,
  untrustedRecord: CurriculumReviewRecord,
): Promise<void> {
  const record = validateRecord(untrustedRecord);
  const initialEvent = record.auditTrail[0];

  if (
    record.verificationStatus !== "detected"
    || record.auditTrail.length !== 1
    || initialEvent?.action !== "detected"
    || initialEvent.fromStatus !== null
    || initialEvent.toStatus !== "detected"
    || record.createdAt !== record.updatedAt
    || initialEvent.occurredAt !== record.createdAt
  ) {
    throw new CurriculumReviewPersistenceError(
      "invalid_record",
      "A new record must contain only its initial detected event.",
    );
  }

  try {
    const results = await db.batch([
      db.prepare(insertDocumentSql).bind(...toDatabaseColumns(record)),
      db.prepare(insertEventSql).bind(...eventValues(initialEvent, record.document.id)),
    ]);

    if (results.length !== 2 || !results.every(isOneChange)) {
      throw new CurriculumReviewPersistenceError(
        "write_conflict",
        "The curriculum review record was not inserted completely.",
      );
    }
  } catch (error) {
    if (error instanceof CurriculumReviewPersistenceError) throw error;
    throw new CurriculumReviewPersistenceError(
      "write_failed",
      "The document and its audit event could not be saved atomically.",
    );
  }
}

/**
 * Persists exactly one state-machine transition using optimistic concurrency.
 * The migration's event trigger checks that the previous audit state and
 * updated document state match the event before it can be appended.
 */
export async function persistCurriculumReviewTransition(
  db: D1Database,
  untrustedPrevious: CurriculumReviewRecord,
  untrustedNext: CurriculumReviewRecord,
): Promise<void> {
  const previous = validateRecord(untrustedPrevious);
  const next = validateRecord(untrustedNext);
  const prefixMatches = JSON.stringify(next.auditTrail.slice(0, -1))
    === JSON.stringify(previous.auditTrail);
  const event = next.auditTrail[next.auditTrail.length - 1];

  if (
    previous.document.id !== next.document.id
    || JSON.stringify(previous.document) !== JSON.stringify(next.document)
    || previous.createdAt !== next.createdAt
    || next.auditTrail.length !== previous.auditTrail.length + 1
    || !prefixMatches
    || !event
    || event.fromStatus !== previous.verificationStatus
    || event.toStatus !== next.verificationStatus
    || event.occurredAt !== next.updatedAt
  ) {
    throw new CurriculumReviewPersistenceError(
      "invalid_transition",
      "Only one valid state-machine transition can be persisted at a time.",
    );
  }

  const columns = toDatabaseColumns(next);
  const updateValues: DbValue[] = [
    ...columns.slice(1, 24),
    columns[25] ?? null,
    previous.document.id,
    previous.verificationStatus,
    previous.updatedAt,
  ];

  try {
    const results = await db.batch([
      db.prepare(updateDocumentSql).bind(...updateValues),
      db.prepare(insertEventSql).bind(...eventValues(event, next.document.id)),
    ]);

    if (results.length !== 2 || !results.every(isOneChange)) {
      throw new CurriculumReviewPersistenceError(
        "write_conflict",
        "The curriculum review changed elsewhere. Reload it before retrying.",
      );
    }
  } catch (error) {
    if (error instanceof CurriculumReviewPersistenceError) throw error;
    throw new CurriculumReviewPersistenceError(
      "write_failed",
      "The transition and its audit event could not be saved atomically.",
    );
  }
}
