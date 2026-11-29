import { z } from "zod";
import {
  curriculumChapterSchema,
  curriculumDocumentSchema,
  validateChapterPublication,
  type CurriculumDocument,
} from "./curriculum";
import {
  compareCurriculumChapters,
  type CurriculumChangeSet,
  type VersionedChapterSnapshot,
} from "./curriculum-version";
import { sha256Hex } from "./curriculum-ingestion";

export const curriculumVersionChapterSchema = curriculumChapterSchema.extend({
  topicIds: z.array(z.string().trim().min(1).max(200)).max(500),
}).superRefine((chapter, context) => {
  if (new Set(chapter.topicIds).size !== chapter.topicIds.length) {
    context.addIssue({
      code: "custom",
      path: ["topicIds"],
      message: "Topic IDs within a chapter must be unique.",
    });
  }
});

export const curriculumVersionSnapshotSchema = z.object({
  id: z.string().trim().min(1).max(200),
  curriculumKey: z.string().trim().min(1).max(200),
  curriculumId: z.string().trim().min(1).max(200),
  boardId: z.string().trim().min(1).max(100),
  academicSession: z.string().regex(/^\d{4}–\d{2}$/u),
  gradeId: z.string().trim().min(1).max(100),
  subjectId: z.string().trim().min(1).max(100),
  chapters: z.array(curriculumVersionChapterSchema).min(1).max(500),
  sourceDocumentIds: z.array(z.string().trim().min(1).max(200)).min(1).max(100),
  snapshotSha256: z.string().regex(/^[a-f0-9]{64}$/iu),
  createdAt: z.string().datetime(),
  approvedAt: z.string().datetime(),
  approvedBy: z.string().trim().min(1).max(200),
}).superRefine((version, context) => {
  if (Date.parse(version.approvedAt) < Date.parse(version.createdAt)) {
    context.addIssue({
      code: "custom",
      path: ["approvedAt"],
      message: "A curriculum version cannot be approved before it was created.",
    });
  }

  if (new Set(version.chapters.map((chapter) => chapter.id)).size !== version.chapters.length) {
    context.addIssue({
      code: "custom",
      path: ["chapters"],
      message: "Chapter IDs within a curriculum version must be unique.",
    });
  }

  if (new Set(version.chapters.map((chapter) => chapter.chapterOrder)).size !== version.chapters.length) {
    context.addIssue({
      code: "custom",
      path: ["chapters"],
      message: "Chapter order values within a curriculum version must be unique.",
    });
  }

  const actualSources = [...new Set(version.chapters.map((chapter) => chapter.source.documentId))].sort();
  const listedSources = [...version.sourceDocumentIds].sort();
  if (
    actualSources.length !== listedSources.length
    || actualSources.some((id, index) => id !== listedSources[index])
  ) {
    context.addIssue({
      code: "custom",
      path: ["sourceDocumentIds"],
      message: "The source document list must exactly match the chapter provenance references.",
    });
  }

  for (const chapter of version.chapters) {
    if (chapter.curriculumId !== version.curriculumId) {
      context.addIssue({
        code: "custom",
        path: ["chapters"],
        message: "Every chapter must belong to the version's curriculum ID.",
      });
      break;
    }
  }
});

export const curriculumPublicationEventSchema = z.object({
  eventId: z.string().trim().min(1).max(200),
  curriculumKey: z.string().trim().min(1).max(200),
  action: z.enum(["publish", "rollback"]),
  versionId: z.string().trim().min(1).max(200),
  previousVersionId: z.string().trim().min(1).max(200).nullable(),
  actorId: z.string().trim().min(1).max(200),
  actorRole: z.literal("administrator"),
  occurredAt: z.string().datetime(),
  note: z.string().trim().min(1).max(2_000).optional(),
});

export type CurriculumVersionChapter = z.infer<typeof curriculumVersionChapterSchema>;
export type CurriculumVersionSnapshot = z.infer<typeof curriculumVersionSnapshotSchema>;
export type CurriculumPublicationEvent = z.infer<typeof curriculumPublicationEventSchema>;
export type CurriculumPublicationAction = CurriculumPublicationEvent["action"];

export interface CreateCurriculumVersionInput {
  id: string;
  curriculumKey: string;
  curriculumId: string;
  boardId: string;
  academicSession: string;
  gradeId: string;
  subjectId: string;
  chapters: CurriculumVersionChapter[];
  documents: CurriculumDocument[];
  createdAt: string;
  approvedAt: string;
  approvedBy: string;
}

export interface CurriculumPublicationActor {
  id: string;
  role: "reviewer" | "administrator";
}

export interface CurriculumPublicationCommand {
  eventId: string;
  action: CurriculumPublicationAction;
  occurredAt: string;
  actor: CurriculumPublicationActor;
  note?: string;
}

export type CurriculumPublicationErrorCode =
  | "invalid_version"
  | "unverified_source"
  | "forbidden"
  | "invalid_history"
  | "invalid_transition"
  | "already_published"
  | "version_not_previously_published"
  | "duplicate_event";

export class CurriculumPublicationError extends Error {
  constructor(
    public readonly code: CurriculumPublicationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CurriculumPublicationError";
  }
}

function hashPayload(input: {
  curriculumKey: string;
  curriculumId: string;
  boardId: string;
  academicSession: string;
  gradeId: string;
  subjectId: string;
  chapters: CurriculumVersionChapter[];
  sourceDocumentIds: string[];
}): string {
  return JSON.stringify(input);
}

/** Hash the exact immutable curriculum content, excluding approval metadata. */
export async function calculateCurriculumVersionHash(
  input: Pick<
    CurriculumVersionSnapshot,
    | "curriculumKey"
    | "curriculumId"
    | "boardId"
    | "academicSession"
    | "gradeId"
    | "subjectId"
    | "chapters"
    | "sourceDocumentIds"
  >,
): Promise<string> {
  return sha256Hex(new TextEncoder().encode(hashPayload(input)));
}

/**
 * Construct an approved immutable version snapshot only when every chapter
 * passes the existing official-source/page publication gate. This operation
 * does not publish the version to students.
 */
export async function createApprovedCurriculumVersion(
  input: CreateCurriculumVersionInput,
): Promise<CurriculumVersionSnapshot> {
  if (input.chapters.length === 0 || input.chapters.length > 500) {
    throw new CurriculumPublicationError("invalid_version", "A curriculum version must contain 1–500 chapters.");
  }
  if (input.documents.length === 0 || input.documents.length > 100) {
    throw new CurriculumPublicationError("invalid_version", "A curriculum version must reference 1–100 source documents.");
  }
  if (new Set(input.chapters.map((chapter) => chapter.id)).size !== input.chapters.length) {
    throw new CurriculumPublicationError("invalid_version", "Chapter IDs must be unique within a version.");
  }
  if (new Set(input.documents.map((document) => document.id)).size !== input.documents.length) {
    throw new CurriculumPublicationError("invalid_version", "Source document IDs must be unique.");
  }

  const documentById = new Map<string, CurriculumDocument>();
  for (const document of input.documents) {
    const parsed = curriculumDocumentSchema.safeParse(document);
    if (!parsed.success) {
      throw new CurriculumPublicationError("unverified_source", "A source document failed provenance validation.");
    }
    documentById.set(parsed.data.id, parsed.data);
  }

  for (const chapter of input.chapters) {
    const parsedChapter = curriculumVersionChapterSchema.safeParse(chapter);
    if (!parsedChapter.success) {
      throw new CurriculumPublicationError("invalid_version", "A chapter snapshot failed schema validation.");
    }

    const sourceDocument = documentById.get(parsedChapter.data.source.documentId);
    if (!sourceDocument) {
      throw new CurriculumPublicationError(
        "unverified_source",
        "A chapter references a source document that is not included in the version's provenance set.",
      );
    }

    const publicationCheck = validateChapterPublication(parsedChapter.data, sourceDocument);
    if (!publicationCheck.allowed) {
      throw new CurriculumPublicationError(
        "unverified_source",
        "A chapter or its source document has not passed the curriculum publication gate.",
      );
    }
  }

  const chapters = input.chapters
    .map((chapter) => curriculumVersionChapterSchema.parse(chapter))
    .slice()
    .sort((left, right) => left.chapterOrder - right.chapterOrder || left.id.localeCompare(right.id));
  const sourceDocumentIds = [...new Set(chapters.map((chapter) => chapter.source.documentId))].sort();

  const payload = {
    curriculumKey: input.curriculumKey,
    curriculumId: input.curriculumId,
    boardId: input.boardId,
    academicSession: input.academicSession,
    gradeId: input.gradeId,
    subjectId: input.subjectId,
    chapters,
    sourceDocumentIds,
  };

  const snapshotSha256 = await calculateCurriculumVersionHash(payload);
  const parsed = curriculumVersionSnapshotSchema.safeParse({
    id: input.id,
    ...payload,
    snapshotSha256,
    createdAt: input.createdAt,
    approvedAt: input.approvedAt,
    approvedBy: input.approvedBy,
  });

  if (!parsed.success) {
    throw new CurriculumPublicationError("invalid_version", "The approved curriculum version is invalid.");
  }
  return parsed.data;
}

export async function verifyCurriculumVersionIntegrity(
  version: CurriculumVersionSnapshot,
): Promise<boolean> {
  const parsed = curriculumVersionSnapshotSchema.safeParse(version);
  if (!parsed.success) return false;

  const hash = await calculateCurriculumVersionHash({
    curriculumKey: parsed.data.curriculumKey,
    curriculumId: parsed.data.curriculumId,
    boardId: parsed.data.boardId,
    academicSession: parsed.data.academicSession,
    gradeId: parsed.data.gradeId,
    subjectId: parsed.data.subjectId,
    chapters: parsed.data.chapters,
    sourceDocumentIds: parsed.data.sourceDocumentIds,
  });
  return hash === parsed.data.snapshotSha256;
}

function validatePublicationHistory(
  history: readonly CurriculumPublicationEvent[],
): { currentVersionId: string | null; publishedVersionIds: Set<string> } {
  let currentVersionId: string | null = null;
  let previousOccurredAt: number | null = null;
  const eventIds = new Set<string>();
  const publishedVersionIds = new Set<string>();
  let curriculumKey: string | null = null;

  for (const event of history) {
    const parsed = curriculumPublicationEventSchema.safeParse(event);
    if (!parsed.success || eventIds.has(event.eventId)) {
      throw new CurriculumPublicationError("invalid_history", "The curriculum publication history is invalid.");
    }
    if (curriculumKey !== null && curriculumKey !== event.curriculumKey) {
      throw new CurriculumPublicationError("invalid_history", "A publication history cannot mix curriculum keys.");
    }
    if (event.previousVersionId !== currentVersionId) {
      throw new CurriculumPublicationError(
        "invalid_history",
        "A publication history event does not follow the previous published version.",
      );
    }

    const occurredAt = Date.parse(event.occurredAt);
    if (previousOccurredAt !== null && occurredAt < previousOccurredAt) {
      throw new CurriculumPublicationError("invalid_history", "Publication event timestamps are out of order.");
    }

    if (event.action === "publish") {
      if (publishedVersionIds.has(event.versionId)) {
        throw new CurriculumPublicationError("invalid_history", "A version was published more than once.");
      }
      publishedVersionIds.add(event.versionId);
    } else {
      if (!publishedVersionIds.has(event.versionId) || event.versionId === currentVersionId) {
        throw new CurriculumPublicationError("invalid_history", "A rollback target was not previously published.");
      }
    }

    eventIds.add(event.eventId);
    curriculumKey = event.curriculumKey;
    currentVersionId = event.versionId;
    previousOccurredAt = occurredAt;
  }

  return { currentVersionId, publishedVersionIds };
}

export function getCurrentPublishedVersionId(
  history: readonly CurriculumPublicationEvent[],
): string | null {
  return validatePublicationHistory(history).currentVersionId;
}

/**
 * Create the next immutable publication-ledger entry.
 *
 * publish is reserved for a never-before-published approved version.
 * rollback may only point to a version that appears in an earlier publication
 * event for this same curriculum. Neither action mutates version snapshots
 * or prior ledger entries.
 */
export function createCurriculumPublicationEvent(
  version: CurriculumVersionSnapshot,
  history: readonly CurriculumPublicationEvent[],
  command: CurriculumPublicationCommand,
): CurriculumPublicationEvent {
  const parsedVersion = curriculumVersionSnapshotSchema.safeParse(version);
  if (!parsedVersion.success) {
    throw new CurriculumPublicationError("invalid_version", "The target curriculum version is invalid.");
  }

  if (command.actor.role !== "administrator" || command.actor.id.trim().length === 0) {
    throw new CurriculumPublicationError("forbidden", "Only an administrator can change the published curriculum.");
  }

  const parsedHistory = validatePublicationHistory(history);
  if (history.some((event) => event.eventId === command.eventId)) {
    throw new CurriculumPublicationError("duplicate_event", "This publication event ID has already been used.");
  }

  if (history.length > 0 && history[0]!.curriculumKey !== version.curriculumKey) {
    throw new CurriculumPublicationError("invalid_history", "The version and publication history refer to different curricula.");
  }
  if (history.length > 0 && Date.parse(command.occurredAt) < Date.parse(history[history.length - 1]!.occurredAt)) {
    throw new CurriculumPublicationError("invalid_transition", "A publication event cannot predate the current history.");
  }

  if (command.action === "publish") {
    if (
      version.id === parsedHistory.currentVersionId
      || parsedHistory.publishedVersionIds.has(version.id)
    ) {
      throw new CurriculumPublicationError(
        "already_published",
        "This version was already published. Use rollback only to restore a previously published version.",
      );
    }
  } else {
    if (!parsedHistory.publishedVersionIds.has(version.id)) {
      throw new CurriculumPublicationError(
        "version_not_previously_published",
        "Rollback is allowed only to a version that was published previously.",
      );
    }
    if (version.id === parsedHistory.currentVersionId) {
      throw new CurriculumPublicationError(
        "invalid_transition",
        "The target version is already the current publication.",
      );
    }
  }

  const event = {
    eventId: command.eventId,
    curriculumKey: version.curriculumKey,
    action: command.action,
    versionId: version.id,
    previousVersionId: parsedHistory.currentVersionId,
    actorId: command.actor.id,
    actorRole: "administrator" as const,
    occurredAt: command.occurredAt,
    ...(command.note ? { note: command.note } : {}),
  };

  const parsedEvent = curriculumPublicationEventSchema.safeParse(event);
  if (!parsedEvent.success) {
    throw new CurriculumPublicationError("invalid_transition", "The publication event is invalid.");
  }
  return parsedEvent.data;
}

export function compareCurriculumVersionSnapshots(
  previous: CurriculumVersionSnapshot,
  current: CurriculumVersionSnapshot,
): CurriculumChangeSet {
  if (previous.curriculumKey !== current.curriculumKey) {
    throw new CurriculumPublicationError(
      "invalid_version",
      "Only versions for the same curriculum key can be compared.",
    );
  }
  return compareCurriculumChapters(
    previous.chapters as VersionedChapterSnapshot[],
    current.chapters as VersionedChapterSnapshot[],
  );
}
