import {
  curriculumPublicationEventSchema,
  curriculumVersionSnapshotSchema,
  getCurrentPublishedVersionId,
  verifyCurriculumVersionIntegrity,
  type CurriculumPublicationEvent,
  type CurriculumVersionSnapshot,
} from "../src/domain/curriculum-publication";

export type CurriculumPublicationPersistenceErrorCode =
  | "invalid_version"
  | "invalid_event"
  | "not_found"
  | "publication_conflict"
  | "write_failed";

export class CurriculumPublicationPersistenceError extends Error {
  constructor(
    public readonly code: CurriculumPublicationPersistenceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CurriculumPublicationPersistenceError";
  }
}

interface CurriculumVersionRow {
  id: string;
  curriculum_key: string;
  version_json: string;
  snapshot_sha256: string;
  source_document_count: number;
}

interface CurriculumPublicationEventRow {
  event_id: string;
  curriculum_key: string;
  action: "publish" | "rollback";
  version_id: string;
  previous_version_id: string | null;
  actor_id: string;
  actor_role: "administrator";
  occurred_at: string;
  note: string | null;
}

function mapVersion(row: CurriculumVersionRow): CurriculumVersionSnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(row.version_json) as unknown;
  } catch {
    throw new CurriculumPublicationPersistenceError(
      "invalid_version",
      "The stored curriculum version is not valid JSON.",
    );
  }

  const parsed = curriculumVersionSnapshotSchema.safeParse(raw);
  if (
    !parsed.success
    || parsed.data.id !== row.id
    || parsed.data.curriculumKey !== row.curriculum_key
    || parsed.data.snapshotSha256 !== row.snapshot_sha256
    || parsed.data.sourceDocumentIds.length !== row.source_document_count
  ) {
    throw new CurriculumPublicationPersistenceError(
      "invalid_version",
      "Stored curriculum version metadata failed integrity validation.",
    );
  }
  return parsed.data;
}

function sourceReferencesByDocument(version: CurriculumVersionSnapshot): Array<{
  documentId: string;
  references: Array<{ chapterId: string; pageNumber: number; sectionReference?: string }>;
}> {
  const grouped = new Map<string, Array<{ chapterId: string; pageNumber: number; sectionReference?: string }>>();
  for (const chapter of version.chapters) {
    const existing = grouped.get(chapter.source.documentId) ?? [];
    existing.push({
      chapterId: chapter.id,
      pageNumber: chapter.source.pageNumber,
      ...(chapter.source.sectionReference ? { sectionReference: chapter.source.sectionReference } : {}),
    });
    grouped.set(chapter.source.documentId, existing);
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([documentId, references]) => ({ documentId, references }));
}

const insertVersionSql =
  "INSERT INTO curriculum_versions " +
  "(id,curriculum_key,version_json,snapshot_sha256,source_document_count,created_at,approved_at,approved_by) " +
  "VALUES (?,?,?,?,?,?,?,?)";

const insertVersionSourceSql =
  "INSERT INTO curriculum_version_sources " +
  "(curriculum_key,version_id,document_id,source_references_json) VALUES (?,?,?,?)";

const selectVersionSql =
  "SELECT id,curriculum_key,version_json,snapshot_sha256,source_document_count " +
  "FROM curriculum_versions WHERE id = ?";

const selectPublicationHistorySql =
  "SELECT event_id,curriculum_key,action,version_id,previous_version_id," +
  "actor_id,actor_role,occurred_at,note " +
  "FROM curriculum_publication_events WHERE curriculum_key = ? ORDER BY rowid ASC";

const insertPublicationEventSql =
  "INSERT INTO curriculum_publication_events " +
  "(event_id,curriculum_key,action,version_id,previous_version_id,actor_id,actor_role,occurred_at,note) " +
  "VALUES (?,?,?,?,?,?,?,?,?)";

/**
 * Store an approved curriculum snapshot and all of its document/page references
 * in one D1 batch. Immutable triggers prevent later edits or deletion.
 */
export async function persistApprovedCurriculumVersion(
  db: D1Database,
  untrustedVersion: CurriculumVersionSnapshot,
): Promise<void> {
  const parsed = curriculumVersionSnapshotSchema.safeParse(untrustedVersion);
  if (!parsed.success || !(await verifyCurriculumVersionIntegrity(parsed.data))) {
    throw new CurriculumPublicationPersistenceError(
      "invalid_version",
      "The curriculum version failed schema or content-hash validation.",
    );
  }

  const version = parsed.data;
  const sources = sourceReferencesByDocument(version);
  const statements = [
    db.prepare(insertVersionSql).bind(
      version.id,
      version.curriculumKey,
      JSON.stringify(version),
      version.snapshotSha256,
      sources.length,
      version.createdAt,
      version.approvedAt,
      version.approvedBy,
    ),
    ...sources.map((source) =>
      db.prepare(insertVersionSourceSql).bind(
        version.curriculumKey,
        version.id,
        source.documentId,
        JSON.stringify(source.references),
      )
    ),
  ];

  try {
    const results = await db.batch(statements);
    if (results.length !== statements.length || !results.every((result) => result.success && result.meta.changes === 1)) {
      throw new CurriculumPublicationPersistenceError(
        "publication_conflict",
        "The curriculum version and its provenance were not stored completely.",
      );
    }
  } catch (error) {
    if (error instanceof CurriculumPublicationPersistenceError) throw error;
    throw new CurriculumPublicationPersistenceError(
      "write_failed",
      "The curriculum version could not be stored atomically.",
    );
  }
}

/** Load an immutable version and recompute its content hash before returning it. */
export async function loadCurriculumVersion(
  db: D1Database,
  versionId: string,
): Promise<CurriculumVersionSnapshot | null> {
  const id = versionId.trim();
  if (id.length < 1 || id.length > 200) {
    throw new CurriculumPublicationPersistenceError("invalid_version", "The curriculum version ID is invalid.");
  }

  try {
    const row = await db.prepare(selectVersionSql).bind(id).first<CurriculumVersionRow>();
    if (!row) return null;
    const version = mapVersion(row);
    if (!(await verifyCurriculumVersionIntegrity(version))) {
      throw new CurriculumPublicationPersistenceError(
        "invalid_version",
        "The stored curriculum snapshot content hash does not match.",
      );
    }
    return version;
  } catch (error) {
    if (error instanceof CurriculumPublicationPersistenceError) throw error;
    throw new CurriculumPublicationPersistenceError(
      "write_failed",
      "The curriculum version could not be loaded.",
    );
  }
}

/** Return the append-only publication ledger for one curriculum key. */
export async function loadCurriculumPublicationHistory(
  db: D1Database,
  curriculumKey: string,
): Promise<CurriculumPublicationEvent[]> {
  const key = curriculumKey.trim();
  if (key.length < 1 || key.length > 200) {
    throw new CurriculumPublicationPersistenceError(
      "invalid_event",
      "The curriculum key is invalid.",
    );
  }

  try {
    const result = await db.prepare(selectPublicationHistorySql).bind(key).all<CurriculumPublicationEventRow>();
    const events = (result.results ?? []).map((row) => {
      const parsed = curriculumPublicationEventSchema.safeParse({
        eventId: row.event_id,
        curriculumKey: row.curriculum_key,
        action: row.action,
        versionId: row.version_id,
        previousVersionId: row.previous_version_id,
        actorId: row.actor_id,
        actorRole: row.actor_role,
        occurredAt: row.occurred_at,
        ...(row.note ? { note: row.note } : {}),
      });
      if (!parsed.success) {
        throw new CurriculumPublicationPersistenceError(
          "invalid_event",
          "A stored curriculum publication event failed validation.",
        );
      }
      return parsed.data;
    });

    getCurrentPublishedVersionId(events);
    return events;
  } catch (error) {
    if (error instanceof CurriculumPublicationPersistenceError) throw error;
    throw new CurriculumPublicationPersistenceError(
      "write_failed",
      "The curriculum publication history could not be loaded.",
    );
  }
}

/**
 * Append one publication/rollback event. The migration trigger independently
 * checks the currently effective version and that rollback targets were
 * published earlier, protecting against stale concurrent requests.
 */
export async function persistCurriculumPublicationEvent(
  db: D1Database,
  untrustedEvent: CurriculumPublicationEvent,
  knownHistory: readonly CurriculumPublicationEvent[],
): Promise<void> {
  const parsedEvent = curriculumPublicationEventSchema.safeParse(untrustedEvent);
  if (!parsedEvent.success) {
    throw new CurriculumPublicationPersistenceError("invalid_event", "The publication event is invalid.");
  }

  try {
    const current = getCurrentPublishedVersionId(knownHistory);
    if (
      knownHistory.some((event) => event.eventId === parsedEvent.data.eventId)
      || (knownHistory.length > 0 && knownHistory[0]!.curriculumKey !== parsedEvent.data.curriculumKey)
      || parsedEvent.data.previousVersionId !== current
    ) {
      throw new CurriculumPublicationPersistenceError(
        "publication_conflict",
        "The publication history changed. Reload it before retrying.",
      );
    }

    const result = await db.prepare(insertPublicationEventSql).bind(
      parsedEvent.data.eventId,
      parsedEvent.data.curriculumKey,
      parsedEvent.data.action,
      parsedEvent.data.versionId,
      parsedEvent.data.previousVersionId,
      parsedEvent.data.actorId,
      parsedEvent.data.actorRole,
      parsedEvent.data.occurredAt,
      parsedEvent.data.note ?? null,
    ).run();

    if (!result.success || result.meta.changes !== 1) {
      throw new CurriculumPublicationPersistenceError(
        "publication_conflict",
        "The publication event was not appended.",
      );
    }
  } catch (error) {
    if (error instanceof CurriculumPublicationPersistenceError) throw error;
    throw new CurriculumPublicationPersistenceError(
      "publication_conflict",
      "The publication changed or its database invariants were not satisfied.",
    );
  }
}
