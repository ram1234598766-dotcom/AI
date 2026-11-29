import { describe, expect, it } from "vitest";
import {
  CurriculumReviewPersistenceError,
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
}

interface MockDb {
  prepared: MockStatement[];
  results: Array<{ success: boolean; meta: { changes: number } }>;
  fail?: boolean;
  prepare(query: string): MockStatement;
  batch(statements: MockStatement[]): Promise<Array<{ success: boolean; meta: { changes: number } }>>;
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
      };
      db.prepared.push(statement);
      return statement;
    },
    async batch(statements) {
      expect(statements).toHaveLength(2);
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
});
