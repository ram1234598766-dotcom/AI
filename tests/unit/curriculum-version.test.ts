import { describe, expect, it } from "vitest";
import { compareCurriculumChapters, type VersionedChapterSnapshot } from "../../src/domain/curriculum-version";

const oldVersion: VersionedChapterSnapshot[] = [
  { id: "motion", title: "Motion", chapterOrder: 1, inclusionStatus: "included", topicIds: ["distance", "speed"] },
  { id: "force", title: "Force", chapterOrder: 2, inclusionStatus: "included", topicIds: ["newton-laws"] },
  { id: "work", title: "Work and Energy", chapterOrder: 3, inclusionStatus: "included", topicIds: ["work", "power"] },
];

describe("curriculum version comparison", () => {
  it("detects added, removed and modified chapters by stable ID", () => {
    const current: VersionedChapterSnapshot[] = [
      { id: "motion", title: "Motion", chapterOrder: 1, inclusionStatus: "included", topicIds: ["distance", "speed"] },
      { id: "force", title: "Force and Laws of Motion", chapterOrder: 3, inclusionStatus: "included", topicIds: ["newton-laws", "momentum"] },
      { id: "energy", title: "Energy Resources", chapterOrder: 2, inclusionStatus: "included", topicIds: ["renewable", "non-renewable"] },
    ];

    const changes = compareCurriculumChapters(oldVersion, current);
    expect(changes.added.map((chapter) => chapter.id)).toEqual(["energy"]);
    expect(changes.removed.map((chapter) => chapter.id)).toEqual(["work"]);
    expect(changes.modified).toHaveLength(1);
    expect(changes.modified[0].before.title).toBe("Force");
    expect(changes.modified[0].after.title).toBe("Force and Laws of Motion");
  });

  it("returns empty change groups for identical versions", () => {
    expect(compareCurriculumChapters(oldVersion, oldVersion)).toEqual({
      added: [], removed: [], modified: [],
    });
  });

  it("does not mutate either input version", () => {
    const previousCopy = structuredClone(oldVersion);
    const current: VersionedChapterSnapshot[] = [
      { id: "force", title: "Force", chapterOrder: 1, inclusionStatus: "included", topicIds: ["newton-laws"] },
    ];
    const currentCopy = structuredClone(current);
    compareCurriculumChapters(oldVersion, current);
    expect(oldVersion).toEqual(previousCopy);
    expect(current).toEqual(currentCopy);
  });

  it("rejects duplicate stable chapter IDs rather than silently overwriting records", () => {
    const duplicate = [oldVersion[0], oldVersion[0]];
    expect(() => compareCurriculumChapters(duplicate, oldVersion)).toThrow(/Duplicate chapter ID/);
  });
});
