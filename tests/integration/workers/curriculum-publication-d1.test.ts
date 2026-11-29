import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  applyCurriculumReviewCommand,
  createCurriculumReviewRecord,
  type CurriculumReviewCommand,
  type CurriculumReviewRecord,
} from "../../../src/domain/curriculum-review";
import {
  createApprovedCurriculumVersion,
  createCurriculumPublicationEvent,
  getCurrentPublishedVersionId,
  type CurriculumPublicationEvent,
  type CurriculumVersionSnapshot,
} from "../../../src/domain/curriculum-publication";
import {
  loadCurriculumPublicationHistory,
  loadCurriculumVersion,
  persistApprovedCurriculumVersion,
  persistCurriculumPublicationEvent,
} from "../../../worker/curriculum-publication-repository";
import {
  persistCurriculumReviewTransition,
  persistNewCurriculumReviewRecord,
} from "../../../worker/curriculum-review-repository";

const db = env.DB;

function command(
  type: CurriculumReviewCommand["type"],
  occurredAt: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type,
    eventId: "seed-" + crypto.randomUUID(),
    occurredAt,
    actor: { id: "seed-admin", role: "system" },
    ...extra,
  };
}

async function persistReviewStep(
  previous: CurriculumReviewRecord,
  nextCommand: unknown,
): Promise<CurriculumReviewRecord> {
  const next = applyCurriculumReviewCommand(previous, nextCommand);
  await persistCurriculumReviewTransition(db, previous, next);
  return next;
}

async function createApprovedSourceDocument(): Promise<{
  id: string;
  document: {
    id: string;
    title: string;
    sourceUrl: string;
    documentType: "curriculum";
    academicSession: string;
    retrievedAt: string;
    contentSha256: string;
    pageCount: number;
    verificationStatus: "approved";
  };
}> {
  const id = "publication-source-" + crypto.randomUUID();
  const base = Date.now() - 30_000;
  const at = (seconds: number) => new Date(base + seconds * 1000).toISOString();

  let record = createCurriculumReviewRecord({
    document: {
      id,
      title: "Test-only source document for publication tests",
      sourceUrl: "https://cbseacademic.nic.in/test-curriculum.pdf",
      academicSession: "2026–27",
      documentType: "curriculum",
    },
    eventId: id + "-detected",
    occurredAt: at(0),
    actor: { id: "seed-worker", role: "system" },
  });
  await persistNewCurriculumReviewRecord(db, record);

  record = await persistReviewStep(record, command("retrieve", at(1), {
    retrieval: {
      finalUrl: "https://cbseacademic.nic.in/test-curriculum.pdf",
      retrievedAt: at(1),
      contentSha256: "a".repeat(64),
      byteLength: 2048,
      contentType: "application/pdf",
    },
  }));
  record = await persistReviewStep(record, command("extract", at(2), {
    extraction: {
      extractionMethod: "pdfjs_text_layer",
      pageCount: 8,
      textPageCount: 8,
      noTextLayerPageCount: 0,
      extractionStatus: "complete",
      reviewFlags: [],
    },
  }));
  record = await persistReviewStep(record, {
    ...command("submit_for_validation", at(3)),
    actor: { id: "seed-reviewer", role: "reviewer" },
  });
  record = await persistReviewStep(record, {
    ...command("validate", at(4)),
    actor: { id: "seed-reviewer", role: "reviewer" },
  });
  record = await persistReviewStep(record, {
    ...command("submit_for_approval", at(5)),
    actor: { id: "seed-reviewer", role: "reviewer" },
  });
  record = await persistReviewStep(record, {
    ...command("approve", at(6)),
    actor: { id: "seed-admin", role: "administrator" },
  });

  return {
    id,
    document: {
      id,
      title: "Test-only source document for publication tests",
      sourceUrl: "https://cbseacademic.nic.in/test-curriculum.pdf",
      documentType: "curriculum",
      academicSession: "2026–27",
      retrievedAt: at(1),
      contentSha256: "a".repeat(64),
      pageCount: 8,
      verificationStatus: "approved",
    },
  };
}

async function createVersion(
  id: string,
  source: Awaited<ReturnType<typeof createApprovedSourceDocument>>,
  variant: "first" | "second" | "third",
): Promise<CurriculumVersionSnapshot> {
  const chapterOneTitle = variant === "second" ? "Motion and Speed" : "Motion";
  const forceTopics = variant === "third" ? ["newton-laws", "momentum", "impulse"] : ["newton-laws"];
  const createdAt = new Date().toISOString();
  const approvedAt = new Date(Date.now() + 1).toISOString();

  const curriculumKey = "cbse:2026-27:class-11:physics:" + source.id;
  const curriculumId = "cbse-class-11-physics-2026-27:" + source.id;
  return createApprovedCurriculumVersion({
    id,
    curriculumKey,
    curriculumId,
    boardId: "cbse",
    academicSession: "2026–27",
    gradeId: "class-11",
    subjectId: "physics",
    chapters: [
      {
        id: "motion",
        curriculumId: "cbse-class-11-physics-2026-27",
        title: chapterOneTitle,
        chapterOrder: 1,
        inclusionStatus: "included",
        chapterStatus: "approved",
        source: { documentId: source.id, pageNumber: 2, sectionReference: "2.1" },
        topicIds: ["distance", "speed"],
      },
      {
        id: "force",
        curriculumId: "cbse-class-11-physics-2026-27",
        title: "Force",
        chapterOrder: 2,
        inclusionStatus: "included",
        chapterStatus: "approved",
        source: { documentId: source.id, pageNumber: 5, sectionReference: "5.1" },
        topicIds: forceTopics,
      },
    ],
    documents: [source.document],
    createdAt,
    approvedAt,
    approvedBy: "seed-admin",
  });
}

function publicationCommand(
  action: "publish" | "rollback",
  eventId: string,
  occurredAt: string,
  note?: string,
) {
  return {
    action,
    eventId,
    occurredAt,
    actor: { id: "seed-admin", role: "administrator" as const },
    ...(note ? { note } : {}),
  };
}

describe("curriculum version publication D1 integration", () => {
  it("publishes successive approved snapshots then rolls back by appending a new event", async () => {
    const source = await createApprovedSourceDocument();
    const version1 = await createVersion("version-1-" + crypto.randomUUID(), source, "first");
    const version2 = await createVersion("version-2-" + crypto.randomUUID(), source, "second");

    await persistApprovedCurriculumVersion(db, version1);
    await persistApprovedCurriculumVersion(db, version2);

    const loadedVersion1 = await loadCurriculumVersion(db, version1.id);
    expect(loadedVersion1?.snapshotSha256).toBe(version1.snapshotSha256);
    expect(loadedVersion1?.sourceDocumentIds).toEqual([source.id]);

    const history1 = await loadCurriculumPublicationHistory(db, version1.curriculumKey);
    const event1 = createCurriculumPublicationEvent(
      version1,
      history1,
      publicationCommand("publish", "event-" + crypto.randomUUID(), new Date().toISOString()),
    );
    await persistCurriculumPublicationEvent(db, event1, history1);

    const history2 = await loadCurriculumPublicationHistory(db, version1.curriculumKey);
    const event2 = createCurriculumPublicationEvent(
      version2,
      history2,
      publicationCommand("publish", "event-" + crypto.randomUUID(), new Date(Date.now() + 1).toISOString()),
    );
    await persistCurriculumPublicationEvent(db, event2, history2);

    const historyBeforeRollback = await loadCurriculumPublicationHistory(db, version1.curriculumKey);
    const rollback = createCurriculumPublicationEvent(
      version1,
      historyBeforeRollback,
      publicationCommand(
        "rollback",
        "event-" + crypto.randomUUID(),
        new Date(Date.now() + 2).toISOString(),
        "Restore the previous approved version.",
      ),
    );
    await persistCurriculumPublicationEvent(db, rollback, historyBeforeRollback);

    const finalHistory = await loadCurriculumPublicationHistory(db, version1.curriculumKey);
    expect(finalHistory.map((event) => event.action)).toEqual(["publish", "publish", "rollback"]);
    expect(finalHistory.map((event) => event.versionId)).toEqual([
      version1.id,
      version2.id,
      version1.id,
    ]);
    expect(getCurrentPublishedVersionId(finalHistory)).toBe(version1.id);

    const originalVersion1 = await loadCurriculumVersion(db, version1.id);
    const originalVersion2 = await loadCurriculumVersion(db, version2.id);
    expect(originalVersion1).toEqual(version1);
    expect(originalVersion2).toEqual(version2);
  });

  it("refuses rollback to a version that was approved but never published", async () => {
    const source = await createApprovedSourceDocument();
    const published = await createVersion("published-" + crypto.randomUUID(), source, "first");
    const candidate = await createVersion("candidate-" + crypto.randomUUID(), source, "third");
    await persistApprovedCurriculumVersion(db, published);
    await persistApprovedCurriculumVersion(db, candidate);

    const emptyHistory: CurriculumPublicationEvent[] = [];
    const first = createCurriculumPublicationEvent(
      published,
      emptyHistory,
      publicationCommand("publish", "publish-" + crypto.randomUUID(), new Date().toISOString()),
    );
    await persistCurriculumPublicationEvent(db, first, emptyHistory);

    const history = await loadCurriculumPublicationHistory(db, published.curriculumKey);
    expect(() => createCurriculumPublicationEvent(
      candidate,
      history,
      publicationCommand("rollback", "rollback-" + crypto.randomUUID(), new Date(Date.now() + 1).toISOString()),
    )).toThrowError(expect.objectContaining({ code: "version_not_previously_published" }));
  });

  it("database triggers reject snapshot edits and publication-history mutation", async () => {
    const source = await createApprovedSourceDocument();
    const version = await createVersion("immutable-" + crypto.randomUUID(), source, "first");
    await persistApprovedCurriculumVersion(db, version);

    await expect(
      db.prepare("UPDATE curriculum_versions SET approved_by = ? WHERE id = ?")
        .bind("different-admin", version.id)
        .run(),
    ).rejects.toThrow(/immutable/);

    const history: CurriculumPublicationEvent[] = [];
    const event = createCurriculumPublicationEvent(
      version,
      history,
      publicationCommand("publish", "publish-" + crypto.randomUUID(), new Date().toISOString()),
    );
    await persistCurriculumPublicationEvent(db, event, history);

    await expect(
      db.prepare("DELETE FROM curriculum_publication_events WHERE event_id = ?")
        .bind(event.eventId)
        .run(),
    ).rejects.toThrow(/append-only/);
  });

  it("rejects a concurrent event built against a stale publication pointer", async () => {
    const source = await createApprovedSourceDocument();
    const version1 = await createVersion("stale-v1-" + crypto.randomUUID(), source, "first");
    const version2 = await createVersion("stale-v2-" + crypto.randomUUID(), source, "second");
    const version3 = await createVersion("stale-v3-" + crypto.randomUUID(), source, "third");

    await persistApprovedCurriculumVersion(db, version1);
    await persistApprovedCurriculumVersion(db, version2);
    await persistApprovedCurriculumVersion(db, version3);

    const empty: CurriculumPublicationEvent[] = [];
    const first = createCurriculumPublicationEvent(
      version1,
      empty,
      publicationCommand("publish", "stale-p1-" + crypto.randomUUID(), new Date().toISOString()),
    );
    await persistCurriculumPublicationEvent(db, first, empty);

    const staleHistory = await loadCurriculumPublicationHistory(db, version1.curriculumKey);
    const event2 = createCurriculumPublicationEvent(
      version2,
      staleHistory,
      publicationCommand("publish", "stale-p2-" + crypto.randomUUID(), new Date(Date.now() + 1).toISOString()),
    );
    await persistCurriculumPublicationEvent(db, event2, staleHistory);

    const staleEvent = createCurriculumPublicationEvent(
      version3,
      staleHistory,
      publicationCommand("publish", "stale-p3-" + crypto.randomUUID(), new Date(Date.now() + 2).toISOString()),
    );
    await expect(persistCurriculumPublicationEvent(db, staleEvent, staleHistory))
      .rejects.toMatchObject({ code: "publication_conflict" });

    const finalHistory = await loadCurriculumPublicationHistory(db, version1.curriculumKey);
    expect(finalHistory).toHaveLength(2);
    expect(getCurrentPublishedVersionId(finalHistory)).toBe(version2.id);
  });
});
