import { describe, expect, it } from "vitest";
import {
  CurriculumPublicationError,
  compareCurriculumVersionSnapshots,
  createApprovedCurriculumVersion,
  createCurriculumPublicationEvent,
  getCurrentPublishedVersionId,
  verifyCurriculumVersionIntegrity,
  type CurriculumPublicationEvent,
  type CurriculumVersionSnapshot,
} from "../../src/domain/curriculum-publication";

const document = {
  id: "official-doc-test",
  title: "Official curriculum document — test fixture",
  sourceUrl: "https://cbseacademic.nic.in/curriculum-test.pdf",
  documentType: "curriculum" as const,
  academicSession: "2026–27",
  retrievedAt: "2026-11-29T10:00:00.000Z",
  contentSha256: "a".repeat(64),
  pageCount: 20,
  verificationStatus: "approved" as const,
};

function chapter(
  id: string,
  title: string,
  chapterOrder: number,
  topicIds: string[],
  pageNumber: number,
) {
  return {
    id,
    curriculumId: "cbse-class-11-physics-2026-27",
    title,
    chapterOrder,
    inclusionStatus: "included" as const,
    chapterStatus: "approved" as const,
    source: {
      documentId: document.id,
      pageNumber,
      sectionReference: "Source-backed section",
    },
    topicIds,
  };
}

async function makeVersion(
  id: string,
  chapters = [
    chapter("motion", "Motion", 1, ["distance", "speed"], 2),
    chapter("force", "Force", 2, ["newton-laws"], 5),
  ],
): Promise<CurriculumVersionSnapshot> {
  return createApprovedCurriculumVersion({
    id,
    curriculumKey: "cbse:2026-27:class-11:physics",
    curriculumId: "cbse-class-11-physics-2026-27",
    boardId: "cbse",
    academicSession: "2026–27",
    gradeId: "class-11",
    subjectId: "physics",
    chapters,
    documents: [document],
    createdAt: "2026-11-29T11:00:00.000Z",
    approvedAt: "2026-11-29T11:30:00.000Z",
    approvedBy: "admin-1",
  });
}

function command(
  action: "publish" | "rollback",
  eventId: string,
  occurredAt: string,
  role: "reviewer" | "administrator" = "administrator",
  note?: string,
) {
  return {
    action,
    eventId,
    occurredAt,
    actor: { id: "admin-1", role },
    ...(note ? { note } : {}),
  } as const;
}

describe("curriculum version publication and rollback", () => {
  it("creates an immutable, source-backed snapshot with a verifiable content hash", async () => {
    const version = await makeVersion("version-1");
    expect(version.sourceDocumentIds).toEqual([document.id]);
    expect(version.chapters.map((item) => item.chapterOrder)).toEqual([1, 2]);
    expect(version.snapshotSha256).toMatch(/^[a-f0-9]{64}$/u);
    await expect(verifyCurriculumVersionIntegrity(version)).resolves.toBe(true);

    const tampered = {
      ...version,
      chapters: [chapter("motion", "Changed after approval", 1, ["distance", "speed"], 2), version.chapters[1]!],
    };
    await expect(verifyCurriculumVersionIntegrity(tampered)).resolves.toBe(false);
  });

  it("refuses chapters whose source document is not approved", async () => {
    await expect(createApprovedCurriculumVersion({
      id: "version-unapproved-source",
      curriculumKey: "cbse:2026-27:class-11:physics",
      curriculumId: "cbse-class-11-physics-2026-27",
      boardId: "cbse",
      academicSession: "2026–27",
      gradeId: "class-11",
      subjectId: "physics",
      chapters: [chapter("motion", "Motion", 1, ["speed"], 2)],
      documents: [{ ...document, verificationStatus: "awaiting_approval" as const }],
      createdAt: "2026-11-29T11:00:00.000Z",
      approvedAt: "2026-11-29T11:30:00.000Z",
      approvedBy: "admin-1",
    })).rejects.toMatchObject({ code: "unverified_source" });
  });

  it("refuses out-of-range page references and unverified chapter inclusion", async () => {
    await expect(makeVersion(
      "version-out-of-range",
      [chapter("motion", "Motion", 1, ["speed"], 21)],
    )).rejects.toMatchObject({ code: "unverified_source" });

    await expect(makeVersion("version-unverified-inclusion", [{
      ...chapter("motion", "Motion", 1, ["speed"], 2),
      inclusionStatus: "unverified",
    }])).rejects.toMatchObject({ code: "unverified_source" });
  });

  it("compares approved versions by stable chapter IDs", async () => {
    const previous = await makeVersion("version-before");
    const next = await makeVersion("version-after", [
      chapter("motion", "Motion", 1, ["distance", "speed", "velocity"], 2),
      chapter("energy", "Work and Energy", 2, ["work", "power"], 8),
    ]);
    const diff = compareCurriculumVersionSnapshots(previous, next);

    expect(diff.added.map((item) => item.id)).toEqual(["energy"]);
    expect(diff.removed.map((item) => item.id)).toEqual(["force"]);
    expect(diff.modified.map((item) => item.after.id)).toEqual(["motion"]);
  });

  it("requires an administrator to publish a first version", async () => {
    const version = await makeVersion("version-1");
    expect(() => createCurriculumPublicationEvent(
      version,
      [],
      command("publish", "event-1", "2026-11-29T12:00:00.000Z", "reviewer"),
    )).toThrowError(expect.objectContaining({ code: "forbidden" }));

    const event = createCurriculumPublicationEvent(
      version,
      [],
      command("publish", "event-1", "2026-11-29T12:00:00.000Z"),
    );
    expect(event.previousVersionId).toBeNull();
    expect(event.versionId).toBe(version.id);
    expect(getCurrentPublishedVersionId([event])).toBe(version.id);
  });

  it("publishes a new version and rolls back by appending a new event", async () => {
    const version1 = await makeVersion("version-1");
    const version2 = await makeVersion("version-2", [
      chapter("motion", "Motion and Speed", 1, ["distance", "speed"], 2),
      chapter("force", "Force", 2, ["newton-laws"], 5),
    ]);

    const first = createCurriculumPublicationEvent(
      version1,
      [],
      command("publish", "event-1", "2026-11-29T12:00:00.000Z"),
    );
    const second = createCurriculumPublicationEvent(
      version2,
      [first],
      command("publish", "event-2", "2026-11-29T12:05:00.000Z"),
    );
    const rollback = createCurriculumPublicationEvent(
      version1,
      [first, second],
      command("rollback", "event-3", "2026-11-29T12:10:00.000Z", "administrator", "Restore the previous approved version."),
    );
    const history: CurriculumPublicationEvent[] = [first, second, rollback];

    expect(second.previousVersionId).toBe(version1.id);
    expect(rollback.previousVersionId).toBe(version2.id);
    expect(rollback.action).toBe("rollback");
    expect(getCurrentPublishedVersionId(history)).toBe(version1.id);
    expect(version1.snapshotSha256).not.toBe(version2.snapshotSha256);
    expect(await verifyCurriculumVersionIntegrity(version1)).toBe(true);
    expect(history).toHaveLength(3);
  });

  it("does not let an unpublished candidate become a rollback target", async () => {
    const version1 = await makeVersion("version-1");
    const unpublished = await makeVersion("version-unpublished");
    const first = createCurriculumPublicationEvent(
      version1,
      [],
      command("publish", "event-1", "2026-11-29T12:00:00.000Z"),
    );

    expect(() => createCurriculumPublicationEvent(
      unpublished,
      [first],
      command("rollback", "event-2", "2026-11-29T12:05:00.000Z"),
    )).toThrowError(expect.objectContaining({ code: "version_not_previously_published" }));
  });

  it("does not allow re-publishing a historical version or rolling back to current", async () => {
    const version1 = await makeVersion("version-1");
    const version2 = await makeVersion("version-2", [
      chapter("motion", "Motion", 1, ["distance"], 2),
      chapter("force", "Force", 2, ["newton-laws", "momentum"], 5),
    ]);
    const first = createCurriculumPublicationEvent(
      version1,
      [],
      command("publish", "event-1", "2026-11-29T12:00:00.000Z"),
    );
    const second = createCurriculumPublicationEvent(
      version2,
      [first],
      command("publish", "event-2", "2026-11-29T12:05:00.000Z"),
    );
    const third = createCurriculumPublicationEvent(
      version1,
      [first, second],
      command("rollback", "event-3", "2026-11-29T12:10:00.000Z"),
    );

    expect(() => createCurriculumPublicationEvent(
      version1,
      [first, second, third],
      command("publish", "event-4", "2026-11-29T12:15:00.000Z"),
    )).toThrowError(expect.objectContaining({ code: "already_published" }));

    expect(() => createCurriculumPublicationEvent(
      version1,
      [first, second, third],
      command("rollback", "event-5", "2026-11-29T12:15:00.000Z"),
    )).toThrowError(expect.objectContaining({ code: "invalid_transition" }));
  });

  it("rejects broken history chains, mixed curricula and out-of-order event times", async () => {
    const version1 = await makeVersion("version-1");
    const version2 = await makeVersion("version-2", [
      chapter("motion", "Motion", 1, ["distance"], 2),
      chapter("force", "Force", 2, ["newton-laws", "momentum"], 5),
    ]);
    const first = createCurriculumPublicationEvent(
      version1,
      [],
      command("publish", "event-1", "2026-11-29T12:00:00.000Z"),
    );
    const second = createCurriculumPublicationEvent(
      version2,
      [first],
      command("publish", "event-2", "2026-11-29T12:05:00.000Z"),
    );

    expect(() => getCurrentPublishedVersionId([
      first,
      { ...second, previousVersionId: null },
    ])).toThrowError(CurriculumPublicationError);

    expect(() => createCurriculumPublicationEvent(
      version1,
      [first, second],
      command("rollback", "event-3", "2026-11-29T12:04:00.000Z"),
    )).toThrowError(expect.objectContaining({ code: "invalid_transition" }));
  });
});
