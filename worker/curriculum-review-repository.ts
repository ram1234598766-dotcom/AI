import {
  curriculumReviewRecordSchema,
  type CurriculumReviewRecord,
  type CurriculumReviewEvent,
} from "../src/domain/curriculum-review";
import {
  type VerificationStatus,
  verificationStatusSchema,
} from "../src/domain/curriculum";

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

interface ReviewDocumentRow {
  id: string;
  title: string;
  source_url: string;
  academic_session: string;
  document_type: CurriculumReviewRecord["document"]["documentType"];
  verification_status: VerificationStatus;
  final_url: string | null;
  retrieved_at: string | null;
  content_sha256: string | null;
  byte_length: number | null;
  content_type: "application/pdf" | "text/plain" | null;
  extraction_method: "pdfjs_text_layer" | "plain_text" | null;
  extraction_page_count: number | null;
  extraction_text_pages: number | null;
  extraction_no_text_pages: number | null;
  extraction_status: "complete" | "partial" | null;
  extraction_review_flags_json: string | null;
  extraction_error: string | null;
  reviewer_id: string | null;
  approved_by: string | null;
  published_by: string | null;
  published_at: string | null;
  rejection_reason: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ReviewEventRow {
  event_id: string;
  action: CurriculumReviewEvent["action"];
  actor_id: string;
  actor_role: CurriculumReviewEvent["actorRole"];
  from_status: VerificationStatus | null;
  to_status: VerificationStatus;
  occurred_at: string;
  note: string | null;
}

interface JoinedReviewRow extends ReviewDocumentRow {
  event_id: string | null;
  event_action: CurriculumReviewEvent["action"] | null;
  event_actor_id: string | null;
  event_actor_role: CurriculumReviewEvent["actorRole"] | null;
  event_from_status: VerificationStatus | null;
  event_to_status: VerificationStatus | null;
  event_occurred_at: string | null;
  event_note: string | null;
}

export interface CurriculumReviewListOptions {
  statuses?: VerificationStatus[];
  limit?: number;
  offset?: number;
}

export interface CurriculumReviewListResult {
  records: CurriculumReviewRecord[];
  total: number;
  limit: number;
  offset: number;
}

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

const insertTransitionEventSql = "INSERT INTO curriculum_review_events (" +
  "event_id,document_id,action,actor_id,actor_role,from_status,to_status,occurred_at,note" +
  ") SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (" +
  "SELECT 1 FROM curriculum_review_documents WHERE id=? AND verification_status=? AND updated_at=?" +
  ")";

const updateDocumentSql = "UPDATE curriculum_review_documents SET " +
  "title=?,source_url=?,academic_session=?,document_type=?,verification_status=?," +
  "final_url=?,retrieved_at=?,content_sha256=?,byte_length=?,content_type=?," +
  "extraction_method=?,extraction_page_count=?,extraction_text_pages=?," +
  "extraction_no_text_pages=?,extraction_status=?,extraction_review_flags_json=?," +
  "extraction_error=?,reviewer_id=?,approved_by=?,published_by=?,published_at=?," +
  "rejection_reason=?,archived_at=?,updated_at=? " +
  "WHERE id=? AND verification_status=? AND updated_at=?";

const selectOneSql = `
  SELECT d.*,
    e.event_id AS event_id,
    e.action AS event_action,
    e.actor_id AS event_actor_id,
    e.actor_role AS event_actor_role,
    e.from_status AS event_from_status,
    e.to_status AS event_to_status,
    e.occurred_at AS event_occurred_at,
    e.note AS event_note
  FROM curriculum_review_documents d
  LEFT JOIN curriculum_review_events e ON e.document_id = d.id
  WHERE d.id = ?
  ORDER BY e.rowid ASC
`;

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

function readEvent(row: JoinedReviewRow): CurriculumReviewEvent | null {
  if (
    row.event_id === null
    || row.event_action === null
    || row.event_actor_id === null
    || row.event_actor_role === null
    || row.event_to_status === null
    || row.event_occurred_at === null
  ) return null;

  return {
    eventId: row.event_id,
    action: row.event_action,
    actorId: row.event_actor_id,
    actorRole: row.event_actor_role,
    fromStatus: row.event_from_status,
    toStatus: row.event_to_status,
    occurredAt: row.event_occurred_at,
    ...(row.event_note ? { note: row.event_note } : {}),
  };
}

function mapJoinedRows(rows: JoinedReviewRow[]): CurriculumReviewRecord[] {
  const grouped = new Map<string, { document: ReviewDocumentRow; events: CurriculumReviewEvent[] }>();

  for (const row of rows) {
    let group = grouped.get(row.id);
    if (!group) {
      group = { document: row, events: [] };
      grouped.set(row.id, group);
    }
    const event = readEvent(row);
    if (event) group.events.push(event);
  }

  return Array.from(grouped.values(), ({ document: row, events }) => {
    let reviewFlags: string[] | undefined;
    if (row.extraction_review_flags_json !== null) {
      try {
        reviewFlags = JSON.parse(row.extraction_review_flags_json) as string[];
      } catch {
        throw new CurriculumReviewPersistenceError(
          "invalid_record",
          "Stored extraction review flags are not valid JSON.",
        );
      }
    }

    const record = {
      document: {
        id: row.id,
        title: row.title,
        sourceUrl: row.source_url,
        academicSession: row.academic_session,
        documentType: row.document_type,
      },
      verificationStatus: row.verification_status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ...(row.final_url && row.retrieved_at && row.content_sha256 !== null
        && row.byte_length !== null && row.content_type
        ? {
            retrieval: {
              finalUrl: row.final_url,
              retrievedAt: row.retrieved_at,
              contentSha256: row.content_sha256,
              byteLength: row.byte_length,
              contentType: row.content_type,
            },
          }
        : {}),
      ...(row.extraction_method && row.extraction_page_count !== null
        && row.extraction_text_pages !== null && row.extraction_no_text_pages !== null
        && row.extraction_status
        ? {
            extraction: {
              extractionMethod: row.extraction_method,
              pageCount: row.extraction_page_count,
              textPageCount: row.extraction_text_pages,
              noTextLayerPageCount: row.extraction_no_text_pages,
              extractionStatus: row.extraction_status,
              reviewFlags: reviewFlags ?? [],
            },
          }
        : {}),
      ...(row.extraction_error ? { extractionError: row.extraction_error } : {}),
      ...(row.reviewer_id ? { reviewerId: row.reviewer_id } : {}),
      ...(row.approved_by ? { approvedBy: row.approved_by } : {}),
      ...(row.published_by ? { publishedBy: row.published_by } : {}),
      ...(row.published_at ? { publishedAt: row.published_at } : {}),
      ...(row.rejection_reason ? { rejectionReason: row.rejection_reason } : {}),
      ...(row.archived_at ? { archivedAt: row.archived_at } : {}),
      auditTrail: events,
    };

    const parsed = curriculumReviewRecordSchema.safeParse(record);
    if (!parsed.success) {
      throw new CurriculumReviewPersistenceError(
        "invalid_record",
        "Stored curriculum review data failed validation.",
      );
    }
    return parsed.data;
  });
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
      db.prepare(insertTransitionEventSql).bind(
        ...eventValues(event, next.document.id),
        next.document.id,
        next.verificationStatus,
        next.updatedAt,
      ),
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

/**
 * Reads a review record and its ordered audit history. Stored fields are
 * revalidated with the same Zod contract used by the state machine.
 */
export async function loadCurriculumReviewRecord(
  db: D1Database,
  documentId: string,
): Promise<CurriculumReviewRecord | null> {
  const id = documentId.trim();
  if (id.length < 1 || id.length > 200) {
    throw new CurriculumReviewPersistenceError("invalid_record", "The document ID is invalid.");
  }

  try {
    const result = await db.prepare(selectOneSql).bind(id).all<JoinedReviewRow>();
    const rows = result.results ?? [];
    if (rows.length === 0) return null;
    const records = mapJoinedRows(rows);
    return records[0] ?? null;
  } catch (error) {
    if (error instanceof CurriculumReviewPersistenceError) throw error;
    throw new CurriculumReviewPersistenceError(
      "write_failed",
      "The curriculum review record could not be loaded.",
    );
  }
}

/**
 * Returns a bounded, newest-updated-first review queue. The queue and count are
 * read in one D1 batch; all dynamic values are bound parameters.
 */
export async function listCurriculumReviewRecords(
  db: D1Database,
  options: CurriculumReviewListOptions = {},
): Promise<CurriculumReviewListResult> {
  const limit = options.limit ?? 25;
  const offset = options.offset ?? 0;

  if (
    !Number.isSafeInteger(limit) || limit < 1 || limit > 100
    || !Number.isSafeInteger(offset) || offset < 0
    || (options.statuses !== undefined && options.statuses.length > 11)
  ) {
    throw new CurriculumReviewPersistenceError(
      "invalid_record",
      "The curriculum review queue filters are invalid.",
    );
  }

  const statuses: VerificationStatus[] = [];
  for (const candidate of options.statuses ?? []) {
    const parsedStatus = verificationStatusSchema.safeParse(candidate);
    if (!parsedStatus.success) {
      throw new CurriculumReviewPersistenceError(
        "invalid_record",
        "The curriculum review queue contains an unsupported status.",
      );
    }
    statuses.push(parsedStatus.data);
  }

  const uniqueStatuses = [...new Set(statuses)];
  const where = uniqueStatuses.length > 0
    ? "WHERE d.verification_status IN (" + uniqueStatuses.map(() => "?").join(",") + ")"
    : "";
  const filterValues: DbValue[] = uniqueStatuses.map((status) => status);
  const countSql = `SELECT COUNT(*) AS total FROM curriculum_review_documents d ${where}`;
  const pageSql = `
    SELECT d.*,
      e.event_id AS event_id,
      e.action AS event_action,
      e.actor_id AS event_actor_id,
      e.actor_role AS event_actor_role,
      e.from_status AS event_from_status,
      e.to_status AS event_to_status,
      e.occurred_at AS event_occurred_at,
      e.note AS event_note
    FROM curriculum_review_documents d
    LEFT JOIN curriculum_review_events e ON e.document_id = d.id
    WHERE d.id IN (
      SELECT id FROM curriculum_review_documents
      ${uniqueStatuses.length > 0 ? "WHERE verification_status IN (" + uniqueStatuses.map(() => "?").join(",") + ")" : ""}
      ORDER BY updated_at DESC, id ASC
      LIMIT ? OFFSET ?
    )
    ORDER BY d.updated_at DESC, d.id ASC, e.rowid ASC
  `;

  try {
    const [countResult, pageResult] = await db.batch([
      db.prepare(countSql).bind(...filterValues),
      db.prepare(pageSql).bind(...filterValues, limit, offset),
    ]);
    const totalRows = (countResult?.results ?? []) as Array<{ total: number }>;
    const joinedRows = (pageResult?.results ?? []) as JoinedReviewRow[];
    const records = mapJoinedRows(joinedRows);

    return { records, total: Number(totalRows[0]?.total ?? 0), limit, offset };
  } catch (error) {
    if (error instanceof CurriculumReviewPersistenceError) throw error;
    throw new CurriculumReviewPersistenceError(
      "write_failed",
      "The curriculum review queue could not be loaded.",
    );
  }
}
