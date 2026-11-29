import { describe, expect, it } from "vitest";
import {
  CurriculumReviewPersistenceError,
  listCurriculumReviewRecords,
  loadCurriculumReviewRecord,
  persistNewCurriculumReviewRecord,
  persistCurriculumReviewTransition,
} from "../../worker/curriculum-review-repository";
import {
  applyCurriculumReviewCommand,
  createCurriculumReviewRecord,
  type CurriculumReviewRecord,
} from "../../src/domain/curriculum-review";

interface MockStatement {
  query: string;
  values: unknown[];
  bind: (...values: unknown[]) => MockStatement;
  all: <T>() => Promise<{ results: T[] }>;
}

interface MockDb {
  prepared: MockStatement[];
  results: Array<{ success: boolean; meta: { changes: number }; results?: unknown[] }>;
  fail?: boolean;
  prepare(query: string): MockStatement;
  batch(statements: MockStatement[]): Promise<Array<{ success: boolean; meta: { changes: number }; results?: unknown[] }>>;
}

function mockDb(changes = 1): MockDb {
  const db: MockDb = {
    prepared: [],
    results: [
      { success: true, meta: { changes } },
      { success: true, meta: { changes } },
    ],
    prepare(query) {
      const statement: MockStatement = {
        query,
        values: [],
        bind(...values) {
          statement.values = values;
          return statement;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
      };
      db.prepared.push(statement);
      return statement;
    },
    async batch(statements) {
      expect(statements.length).toBeGreaterThanOrEqual(1);
      if (db.fail) throw new Error("simulated D1 failure");
      return db.results;
    },
  };
  return db;
}

const initialAt = "2026-11-29T12:00:00.000Z";

function detected(): CurriculumReviewRecord {
  return createCurriculumReviewRecord({
    document: {
      id: "cbse-doc-1",
      title: "Official CBSE curriculum",
      sourceUrl: "https://cbseacademic.nic.in/curriculum.pdf",
      academicSession: "2026–27",
      documentType: "curriculum",
    },
    eventId: "evt-detected",
    occurredAt: initialAt,
    actor: { id: "system-worker", role: "system" },
  });
}

function retrieved(record: CurriculumReviewRecord): CurriculumReviewRecord {
  return applyCurriculumReviewCommand(record, {
    type: "retrieve",
    eventId: "evt-retrieved",
    occurredAt: "2026-11-29T12:01:00.000Z",
    actor: { id: "system-worker", role: "system" },
    retrieval: {
      finalUrl: "https://cbseacademic.nic.in/curriculum.pdf",
      retrievedAt: "2026-11-29T12:01:00.000Z",
      contentSha256: "a".repeat(64),
      byteLength: 1024,
      contentType: "application/pdf",
    },
  });
}

const documentRow = {
  id: "cbse-doc-1",
  title: "Official CBSE curriculum",
  source_url: "https://cbseacademic.nic.in/curriculum.pdf",
  academic_session: "2026–27",
  document_type: "curriculum" as const,
  verification_status: "retrieved" as const,
  final_url: "https://cbseacademic.nic.in/curriculum.pdf",
  retrieved_at: "2026-11-29T12:01:00.000Z",
  content_sha256: "a".repeat(64),
  byte_length: 1024,
  content_type: "application/pdf" as const,
  extraction_method: null,
  extraction_page_count: null,
  extraction_text_pages: null,
  extraction_no_text_pages: null,
  extraction_status: null,
  extraction_review_flags_json: null,
  extraction_error: null,
  reviewer_id: null,
  approved_by: null,
  published_by: null,
  published_at: null,
  rejection_reason: null,
  archived_at: null,
  created_at: initialAt,
  updated_at: "2026-11-29T12:01:00.000Z",
};

const detectedEventRow = {
  event_id: "evt-detected",
  event_action: "detected" as const,
  event_actor_id: "system-worker",
  event_actor_role: "system" as const,
  event_from_status: null,
  event_to_status: "detected" as const,
  event_occurred_at: initialAt,
  event_note: null,
};

const retrievedEventRow = {
  event_id: "evt-retrieved",
  event_action: "retrieve" as const,
  event_actor_id: "system-worker",
  event_actor_role: "system" as const,
  event_from_status: "detected" as const,
  event_to_status: "retrieved" as const,
  event_occurred_at: "2026-11-29T12:01:00.000Z",
  event_note: null,
};

describe("D1 curriculum review persistence adapter", () => {
  it("inserts a detected document and its first audit event in one batch", async () => {
    const db = mockDb();
    await expect(persistNewCurriculumReviewRecord(db as never, detected())).resolves.toBeUndefined();
    expect(db.prepared).toHaveLength(2);
    expect(db.prepared[0]?.query).toContain("INSERT INTO curriculum_review_documents");
    expect(db.prepared[0]?.values).toHaveLength(26);
    expect(db.prepared[1]?.query).toContain("INSERT INTO curriculum_review_events");
    expect(db.prepared[1]?.values[2]).toBe("detected");
    expect(db.prepared[1]?.values[5]).toBeNull();
    expect(db.prepared[1]?.values[6]).toBe("detected");
  });

  it("uses optimistic state and timestamp checks when saving a transition", async () => {
    const db = mockDb();
    const previous = detected();
    const next = retrieved(previous);
    await expect(persistCurriculumReviewTransition(db as never, previous, next))
      .resolves.toBeUndefined();
    expect(db.prepared[0]?.query).toContain("WHERE id=? AND verification_status=? AND updated_at=?");
    expect(db.prepared[0]?.values.slice(-3)).toEqual([
      previous.document.id,
      "detected",
      previous.updatedAt,
    ]);
    expect(db.prepared[1]?.values[2]).toBe("retrieve");
    expect(db.prepared[1]?.values[5]).toBe("detected");
    expect(db.prepared[1]?.values[6]).toBe("retrieved");
  });

  it("reports a write conflict when the conditional update changes no rows", async () => {
    const db = mockDb(0);
    const previous = detected();
    await expect(persistCurriculumReviewTransition(db as never, previous, retrieved(previous)))
      .rejects.toMatchObject({ code: "write_conflict" });
  });

  it("rejects a fabricated next snapshot without one appended audit event", async () => {
    const db = mockDb();
    const previous = detected();
    await expect(persistCurriculumReviewTransition(db as never, previous, previous))
      .rejects.toMatchObject({ code: "invalid_transition" });
    expect(db.prepared).toHaveLength(0);
  });

  it("prevents changing document identity or source metadata during review", async () => {
    const previous = detected();
    const next = retrieved(previous);
    const edited = {
      ...next,
      document: { ...next.document, sourceUrl: "https://cbse.gov.in/other.pdf" },
    } as CurriculumReviewRecord;
    await expect(persistCurriculumReviewTransition(mockDb() as never, previous, edited))
      .rejects.toMatchObject({ code: "invalid_transition" });
  });

  it("normalizes transaction failures without exposing D1 internals", async () => {
    const db = mockDb();
    db.fail = true;
    await expect(persistNewCurriculumReviewRecord(db as never, detected()))
      .rejects.toMatchObject({
        name: "CurriculumReviewPersistenceError",
        code: "write_failed",
      });
  });

  it("loads a stored review record with its ordered audit event", async () => {
    const db = mockDb();
    db.prepared = [];
    const stmt = {
      query: "SELECT stored row",
      values: ["cbse-doc-1"],
      bind() { return this; },
      async all<T>() {
        return {
          results: [detectedEventRow, retrievedEventRow].map((event) => ({
            ...documentRow,
            event_id: event.event_id,
            event_action: event.event_action,
            event_actor_id: event.event_actor_id,
            event_actor_role: event.event_actor_role,
            event_from_status: event.event_from_status,
            event_to_status: event.event_to_status,
            event_occurred_at: event.event_occurred_at,
            event_note: event.event_note,
          })) as T[],
        };
      },
    };
    db.prepare = (query) => {
      expect(query).toContain("LEFT JOIN curriculum_review_events");
      return stmt;
    };
    const result = await loadCurriculumReviewRecord(db as never, "cbse-doc-1");
    expect(result?.verificationStatus).toBe("retrieved");
    expect(result?.retrieval?.contentSha256).toBe("a".repeat(64));
    expect(result?.auditTrail).toHaveLength(2);
    expect(result?.auditTrail[0]?.eventId).toBe("evt-detected");
    expect(result?.auditTrail[1]?.eventId).toBe("evt-retrieved");
    expect(result?.auditTrail[1]?.toStatus).toBe("retrieved");
  });

  it("returns null when a review record does not exist", async () => {
    const result = await loadCurriculumReviewRecord(mockDb() as never, "missing-doc");
    expect(result).toBeNull();
  });

  it("rejects corrupted stored audit events rather than returning them as trusted data", async () => {
    const db = mockDb();
    const stmt = {
      query: "",
      values: [],
      bind() { return this; },
      async all<T>() {
        return {
          results: [{
            ...documentRow,
            event_id: "evt-detected",
            event_action: retrievedEventRow.event_action,
            event_actor_id: retrievedEventRow.event_actor_id,
            event_actor_role: retrievedEventRow.event_actor_role,
            event_from_status: retrievedEventRow.event_from_status,
            event_to_status: "published",
            event_occurred_at: retrievedEventRow.event_occurred_at,
            event_note: null,
          }] as T[],
        };
      },
    };
    db.prepare = () => stmt;
    await expect(loadCurriculumReviewRecord(db as never, "cbse-doc-1"))
      .rejects.toMatchObject({ code: "invalid_record" });
  });

  it("lists review records using a bounded parameterized status filter", async () => {
    const db = mockDb();
    db.results = [
      { success: true, meta: { changes: 0 }, results: [{ total: 4 }] },
      { success: true, meta: { changes: 0 }, results: [] },
    ];
    const result = await listCurriculumReviewRecords(db as never, {
      statuses: ["awaiting_validation", "awaiting_approval"],
      limit: 10,
      offset: 20,
    });
    expect(result.total).toBe(4);
    expect(result.records).toEqual([]);
    expect(result.limit).toBe(10);
    expect(result.offset).toBe(20);
    expect(db.prepared[0]?.query).toContain("COUNT(*)");
    expect(db.prepared[0]?.values).toEqual(["awaiting_validation", "awaiting_approval"]);
    expect(db.prepared[1]?.values).toEqual(["awaiting_validation", "awaiting_approval", 10, 20]);
  });

  it("rejects invalid status filters and unbounded page sizes", async () => {
    await expect(listCurriculumReviewRecords(mockDb() as never, {
      statuses: ["owner" as never],
    })).rejects.toMatchObject({ code: "invalid_record" });
    await expect(listCurriculumReviewRecords(mockDb() as never, { limit: 1000 }))
      .rejects.toMatchObject({ code: "invalid_record" });
  });
});
