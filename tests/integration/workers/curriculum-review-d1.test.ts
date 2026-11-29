import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  applyCurriculumReviewCommand,
  createCurriculumReviewRecord,
  type CurriculumReviewCommand,
  type CurriculumReviewRecord,
} from "../../../src/domain/curriculum-review";
import {
  listCurriculumReviewRecords,
  loadCurriculumReviewRecord,
  persistCurriculumReviewTransition,
  persistNewCurriculumReviewRecord,
} from "../../../worker/curriculum-review-repository";

const db = env.DB;

function detectedRecord(id: string): CurriculumReviewRecord {
  return createCurriculumReviewRecord({
    document: {
      id,
      title: "CBSE curriculum test record",
      sourceUrl: "https://cbseacademic.nic.in/curriculum.pdf",
      academicSession: "2026–27",
      documentType: "curriculum",
    },
    eventId: `${id}-detected`,
    occurredAt: "2026-11-29T12:00:00.000Z",
    actor: { id: "integration-test-worker", role: "system" },
  });
}

function command(
  type: CurriculumReviewCommand["type"],
  eventId: string,
  occurredAt: string,
  actor: { id: string; role: "system" | "reviewer" | "administrator" },
  extra: Record<string, unknown> = {},
): unknown {
  return { type, eventId, occurredAt, actor, ...extra };
}

async function persistNext(
  previous: CurriculumReviewRecord,
  nextCommand: unknown,
): Promise<CurriculumReviewRecord> {
  const next = applyCurriculumReviewCommand(previous, nextCommand);
  await persistCurriculumReviewTransition(db, previous, next);
  return next;
}

describe("curriculum review D1 integration", () => {
  it("runs the full review and publication lifecycle against local D1", async () => {
    const id = `full-lifecycle-${crypto.randomUUID()}`;
    let record = detectedRecord(id);

    await persistNewCurriculumReviewRecord(db, record);
    expect((await loadCurriculumReviewRecord(db, id))?.verificationStatus).toBe("detected");

    record = await persistNext(record, command(
      "retrieve",
      `${id}-retrieved`,
      "2026-11-29T12:01:00.000Z",
      { id: "ingestion-worker", role: "system" },
      {
        retrieval: {
          finalUrl: "https://cbseacademic.nic.in/curriculum.pdf",
          retrievedAt: "2026-11-29T12:01:00.000Z",
          contentSha256: "a".repeat(64),
          byteLength: 1024,
          contentType: "application/pdf",
        },
      },
    ));

    record = await persistNext(record, command(
      "extract",
      `${id}-extracted`,
      "2026-11-29T12:02:00.000Z",
      { id: "ingestion-worker", role: "system" },
      {
        extraction: {
          extractionMethod: "pdfjs_text_layer",
          pageCount: 3,
          textPageCount: 3,
          noTextLayerPageCount: 0,
          extractionStatus: "complete",
          reviewFlags: [],
        },
      },
    ));

    record = await persistNext(record, command(
      "submit_for_validation",
      `${id}-queued-validation`,
      "2026-11-29T12:03:00.000Z",
      { id: "reviewer-1", role: "reviewer" },
    ));
    record = await persistNext(record, command(
      "validate",
      `${id}-validated`,
      "2026-11-29T12:04:00.000Z",
      { id: "reviewer-1", role: "reviewer" },
    ));
    record = await persistNext(record, command(
      "submit_for_approval",
      `${id}-queued-approval`,
      "2026-11-29T12:05:00.000Z",
      { id: "reviewer-1", role: "reviewer" },
    ));
    record = await persistNext(record, command(
      "approve",
      `${id}-approved`,
      "2026-11-29T12:06:00.000Z",
      { id: "administrator-1", role: "administrator" },
    ));
    record = await persistNext(record, command(
      "publish",
      `${id}-published`,
      "2026-11-29T12:07:00.000Z",
      { id: "administrator-1", role: "administrator" },
    ));

    const stored = await loadCurriculumReviewRecord(db, id);
    expect(stored?.verificationStatus).toBe("published");
    expect(stored?.reviewerId).toBe("reviewer-1");
    expect(stored?.approvedBy).toBe("administrator-1");
    expect(stored?.publishedBy).toBe("administrator-1");
    expect(stored?.extraction?.pageCount).toBe(3);
    expect(stored?.auditTrail.map((event) => event.toStatus)).toEqual([
      "detected",
      "retrieved",
      "extracted",
      "awaiting_validation",
      "validated",
      "awaiting_approval",
      "approved",
      "published",
    ]);
    expect(stored?.auditTrail).toHaveLength(8);

    const queue = await listCurriculumReviewRecords(db, {
      statuses: ["published"],
      limit: 10,
    });
    expect(queue.records.some((item) => item.document.id === id)).toBe(true);
    expect(queue.total).toBeGreaterThanOrEqual(1);
  });

  it("rolls back stale transitions and preserves the latest valid state", async () => {
    const id = `stale-write-${crypto.randomUUID()}`;
    const original = detectedRecord(id);
    await persistNewCurriculumReviewRecord(db, original);

    const retrieved = applyCurriculumReviewCommand(original, command(
      "retrieve",
      `${id}-retrieved`,
      "2026-11-29T12:01:00.000Z",
      { id: "ingestion-worker", role: "system" },
      {
        retrieval: {
          finalUrl: "https://cbseacademic.nic.in/curriculum.pdf",
          retrievedAt: "2026-11-29T12:01:00.000Z",
          contentSha256: "b".repeat(64),
          byteLength: 2048,
          contentType: "application/pdf",
        },
      },
    ));
    await persistCurriculumReviewTransition(db, original, retrieved);

    const staleArchive = applyCurriculumReviewCommand(original, command(
      "archive",
      `${id}-stale-archive`,
      "2026-11-29T12:02:00.000Z",
      { id: "administrator-1", role: "administrator" },
      { note: "Stale snapshot must not overwrite current state." },
    ));

    await expect(persistCurriculumReviewTransition(db, original, staleArchive))
      .rejects.toMatchObject({ code: "write_conflict" });

    const stored = await loadCurriculumReviewRecord(db, id);
    expect(stored?.verificationStatus).toBe("retrieved");
    expect(stored?.auditTrail.map((event) => event.toStatus)).toEqual([
      "detected",
      "retrieved",
    ]);
    expect(stored?.archivedAt).toBeUndefined();
  });

  it("enforces the append-only audit triggers in the actual D1 runtime", async () => {
    const id = `audit-guard-${crypto.randomUUID()}`;
    await persistNewCurriculumReviewRecord(db, detectedRecord(id));

    await expect(
      db.prepare("UPDATE curriculum_review_events SET note = ? WHERE document_id = ?")
        .bind("tampered", id)
        .run(),
    ).rejects.toThrow(/append-only/);

    await expect(
      db.prepare("DELETE FROM curriculum_review_events WHERE document_id = ?")
        .bind(id)
        .run(),
    ).rejects.toThrow(/append-only/);
  });
});
