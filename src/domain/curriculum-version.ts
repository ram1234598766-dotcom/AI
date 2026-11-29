export type ChapterInclusionStatus = "included" | "deleted" | "not_applicable" | "unverified";

export interface VersionedChapterSnapshot {
  /** Stable identifier reused when comparing the same chapter across sessions. */
  id: string;
  title: string;
  chapterOrder: number;
  inclusionStatus: ChapterInclusionStatus;
  topicIds: readonly string[];
}

export interface ModifiedChapter {
  before: VersionedChapterSnapshot;
  after: VersionedChapterSnapshot;
}

export interface CurriculumChangeSet {
  added: VersionedChapterSnapshot[];
  removed: VersionedChapterSnapshot[];
  modified: ModifiedChapter[];
}

function assertUniqueIds(chapters: readonly VersionedChapterSnapshot[], label: string): void {
  const seen = new Set<string>();
  for (const chapter of chapters) {
    if (seen.has(chapter.id)) {
      throw new Error(`Duplicate chapter ID "${chapter.id}" in ${label} curriculum version.`);
    }
    seen.add(chapter.id);
  }
}

function sameTopics(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((topic, index) => topic === right[index]);
}

function isModified(before: VersionedChapterSnapshot, after: VersionedChapterSnapshot): boolean {
  return before.title !== after.title
    || before.chapterOrder !== after.chapterOrder
    || before.inclusionStatus !== after.inclusionStatus
    || !sameTopics(before.topicIds, after.topicIds);
}

/**
 * Compare two curriculum snapshots by stable chapter ID.
 * Source-page changes are intentionally excluded from semantic changes;
 * provenance is versioned separately with the source document records.
 */
export function compareCurriculumChapters(
  previous: readonly VersionedChapterSnapshot[],
  current: readonly VersionedChapterSnapshot[],
): CurriculumChangeSet {
  assertUniqueIds(previous, "previous");
  assertUniqueIds(current, "current");

  const previousById = new Map(previous.map((chapter) => [chapter.id, chapter]));
  const currentById = new Map(current.map((chapter) => [chapter.id, chapter]));

  const added = current
    .filter((chapter) => !previousById.has(chapter.id))
    .slice()
    .sort((a, b) => a.chapterOrder - b.chapterOrder);
  const removed = previous
    .filter((chapter) => !currentById.has(chapter.id))
    .slice()
    .sort((a, b) => a.chapterOrder - b.chapterOrder);
  const modified = previous
    .flatMap((before) => {
      const after = currentById.get(before.id);
      return after && isModified(before, after) ? [{ before, after }] : [];
    })
    .sort((a, b) => a.after.chapterOrder - b.after.chapterOrder);

  return { added, removed, modified };
}
