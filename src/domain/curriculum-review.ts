import { z } from "zod";
import {
  isOfficialCurriculumUrl,
  verificationStatusSchema,
  type VerificationStatus,
} from "./curriculum";
import { MAX_CURRICULUM_DOCUMENT_BYTES } from "./curriculum-ingestion";

export const curriculumReviewActorSchema = z.object({
  id: z.string().trim().min(1).max(200),
  role: z.enum(["system", "reviewer", "administrator"]),
});

export type CurriculumReviewActor = z.infer<typeof curriculumReviewActorSchema>;

const reviewNoteSchema = z.string().trim().min(1).max(2_000);
const isoDateTimeSchema = z.string().datetime();

export const curriculumReviewDocumentSchema = z.object({
  id: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300),
  sourceUrl: z.string().url(),
  academicSession: z.string().regex(/^\d{4}–\d{2}$/u),
  documentType: z.enum([
    "curriculum",
    "textbook",
    "circular",
    "sample_paper",
    "marking_scheme",
    "assessment",
  ]),
}).superRefine((document, context) => {
  if (!isOfficialCurriculumUrl(document.sourceUrl)) {
    context.addIssue({
      code: "custom",
      path: ["sourceUrl"],
      message: "Curriculum review records must originate from an approved official CBSE or NCERT URL.",
    });
  }
});

export const curriculumRetrievalSchema = z.object({
  finalUrl: z.string().url(),
  retrievedAt: isoDateTimeSchema,
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/iu),
  byteLength: z.number().int().min(1).max(MAX_CURRICULUM_DOCUMENT_BYTES),
  contentType: z.enum(["application/pdf", "text/plain"]),
}).superRefine((retrieval, context) => {
  if (!isOfficialCurriculumUrl(retrieval.finalUrl)) {
    context.addIssue({
      code: "custom",
      path: ["finalUrl"],
      message: "The final retrieval URL must remain on an approved official domain.",
    });
  }
});

export const curriculumExtractionSummarySchema = z.object({
  extractionMethod: z.enum(["pdfjs_text_layer", "plain_text"]),
  pageCount: z.number().int().positive(),
  textPageCount: z.number().int().nonnegative(),
  noTextLayerPageCount: z.number().int().nonnegative(),
  extractionStatus: z.enum(["complete", "partial"]),
  reviewFlags: z.array(z.string().trim().min(1).max(500)).max(100),
}).superRefine((summary, context) => {
  if (summary.textPageCount + summary.noTextLayerPageCount !== summary.pageCount) {
    context.addIssue({
      code: "custom",
      path: ["pageCount"],
      message: "Every source page must be accounted for as text or no-text.",
    });
  }
  if (summary.extractionStatus === "complete" && summary.noTextLayerPageCount > 0) {
    context.addIssue({
      code: "custom",
      path: ["extractionStatus"],
      message: "An extraction with pages missing a text layer cannot be marked complete.",
    });
  }
  if (summary.extractionStatus === "partial" && summary.reviewFlags.length === 0) {
    context.addIssue({
      code: "custom",
      path: ["reviewFlags"],
      message: "A partial extraction must include at least one review flag.",
    });
  }
});

export const curriculumReviewActionSchema = z.enum([
  "retrieve",
  "extract",
  "extraction_failed",
  "submit_for_validation",
  "validate",
  "request_reprocessing",
  "submit_for_approval",
  "approve",
  "reject",
  "publish",
  "archive",
]);

export const curriculumReviewEventSchema = z.object({
  eventId: z.string().trim().min(1).max(200),
  action: z.union([z.literal("detected"), curriculumReviewActionSchema]),
  actorId: z.string().trim().min(1).max(200),
  actorRole: z.enum(["system", "reviewer", "administrator"]),
  fromStatus: verificationStatusSchema.nullable(),
  toStatus: verificationStatusSchema,
  occurredAt: isoDateTimeSchema,
  note: reviewNoteSchema.optional(),
});

export const curriculumReviewRecordSchema = z.object({
  document: curriculumReviewDocumentSchema,
  verificationStatus: verificationStatusSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  retrieval: curriculumRetrievalSchema.optional(),
  extraction: curriculumExtractionSummarySchema.optional(),
  extractionError: z.string().trim().min(1).max(2_000).optional(),
  reviewerId: z.string().trim().min(1).max(200).optional(),
  approvedBy: z.string().trim().min(1).max(200).optional(),
  publishedBy: z.string().trim().min(1).max(200).optional(),
  publishedAt: isoDateTimeSchema.optional(),
  rejectionReason: reviewNoteSchema.optional(),
  archivedAt: isoDateTimeSchema.optional(),
  auditTrail: z.array(curriculumReviewEventSchema).min(1),
}).superRefine((record, context) => {
  const statusNeedsRetrieval = [
    "retrieved",
    "extracted",
    "extraction_failed",
    "awaiting_validation",
    "validated",
    "awaiting_approval",
    "approved",
    "published",
    "rejected",
  ].includes(record.verificationStatus);

  if (statusNeedsRetrieval && !record.retrieval) {
    context.addIssue({
      code: "custom",
      path: ["retrieval"],
      message: "This verification state requires a completed retrieval record.",
    });
  }

  const statusNeedsExtraction = [
    "awaiting_validation",
    "validated",
    "awaiting_approval",
    "approved",
    "published",
  ].includes(record.verificationStatus);

  if (statusNeedsExtraction && !record.extraction) {
    context.addIssue({
      code: "custom",
      path: ["extraction"],
      message: "This verification state requires an extraction summary.",
    });
  }

  if (
    ["validated", "awaiting_approval", "approved", "published"].includes(record.verificationStatus)
    && !record.reviewerId
  ) {
    context.addIssue({
      code: "custom",
      path: ["reviewerId"],
      message: "This verification state requires a recorded validator.",
    });
  }

  if (["approved", "published"].includes(record.verificationStatus) && !record.approvedBy) {
    context.addIssue({
      code: "custom",
      path: ["approvedBy"],
      message: "This verification state requires a recorded approver.",
    });
  }

  if (record.verificationStatus === "published" && (!record.publishedBy || !record.publishedAt)) {
    context.addIssue({
      code: "custom",
      path: ["publishedBy"],
      message: "Published records require publisher identity and publication time.",
    });
  }

  if (record.verificationStatus === "extraction_failed" && !record.extractionError) {
    context.addIssue({
      code: "custom",
      path: ["extractionError"],
      message: "A failed extraction requires a failure reason.",
    });
  }

  if (record.verificationStatus === "rejected" && !record.rejectionReason) {
    context.addIssue({
      code: "custom",
      path: ["rejectionReason"],
      message: "A rejected record requires a reason.",
    });
  }

  const lastEvent = record.auditTrail[record.auditTrail.length - 1];
  if (lastEvent && lastEvent.toStatus !== record.verificationStatus) {
    context.addIssue({
      code: "custom",
      path: ["auditTrail"],
      message: "The final audit event must match the record's current verification state.",
    });
  }
});

export type CurriculumReviewDocument = z.infer<typeof curriculumReviewDocumentSchema>;
export type CurriculumRetrieval = z.infer<typeof curriculumRetrievalSchema>;
export type CurriculumExtractionSummary = z.infer<typeof curriculumExtractionSummarySchema>;
export type CurriculumReviewAction = z.infer<typeof curriculumReviewActionSchema>;
export type CurriculumReviewEvent = z.infer<typeof curriculumReviewEventSchema>;
export type CurriculumReviewRecord = z.infer<typeof curriculumReviewRecordSchema>;

interface CommandBase {
  eventId: string;
  occurredAt: string;
  actor: CurriculumReviewActor;
  note?: string;
}

export type CurriculumReviewCommand =
  | (CommandBase & { type: "retrieve"; retrieval: CurriculumRetrieval })
  | (CommandBase & { type: "extract"; extraction: CurriculumExtractionSummary })
  | (CommandBase & { type: "extraction_failed"; reason: string })
  | (CommandBase & { type: "submit_for_validation" })
  | (CommandBase & { type: "validate" })
  | (CommandBase & { type: "request_reprocessing"; note: string })
  | (CommandBase & { type: "submit_for_approval" })
  | (CommandBase & { type: "approve" })
  | (CommandBase & { type: "reject"; reason: string })
  | (CommandBase & { type: "publish" })
  | (CommandBase & { type: "archive"; note: string });

const commandBaseSchema = {
  eventId: z.string().trim().min(1).max(200),
  occurredAt: isoDateTimeSchema,
  actor: curriculumReviewActorSchema,
  note: reviewNoteSchema.optional(),
};

export const curriculumReviewCommandSchema = z.discriminatedUnion("type", [
  z.object({ ...commandBaseSchema, type: z.literal("retrieve"), retrieval: curriculumRetrievalSchema }),
  z.object({ ...commandBaseSchema, type: z.literal("extract"), extraction: curriculumExtractionSummarySchema }),
  z.object({ ...commandBaseSchema, type: z.literal("extraction_failed"), reason: reviewNoteSchema }),
  z.object({ ...commandBaseSchema, type: z.literal("submit_for_validation") }),
  z.object({ ...commandBaseSchema, type: z.literal("validate") }),
  z.object({ ...commandBaseSchema, type: z.literal("request_reprocessing"), note: reviewNoteSchema }),
  z.object({ ...commandBaseSchema, type: z.literal("submit_for_approval") }),
  z.object({ ...commandBaseSchema, type: z.literal("approve") }),
  z.object({ ...commandBaseSchema, type: z.literal("reject"), reason: reviewNoteSchema }),
  z.object({ ...commandBaseSchema, type: z.literal("publish") }),
  z.object({ ...commandBaseSchema, type: z.literal("archive"), note: reviewNoteSchema }),
]);

export type CurriculumReviewErrorCode =
  | "invalid_record"
  | "invalid_command"
  | "invalid_transition"
  | "forbidden"
  | "incomplete_extraction"
  | "duplicate_event";

export class CurriculumReviewError extends Error {
  constructor(
    public readonly code: CurriculumReviewErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CurriculumReviewError";
  }
}

export interface CreateCurriculumReviewRecordInput {
  document: CurriculumReviewDocument;
  eventId: string;
  occurredAt: string;
  actor: CurriculumReviewActor;
}

function requireRole(actor: CurriculumReviewActor, roles: CurriculumReviewActor["role"][]): void {
  if (!roles.includes(actor.role)) {
    throw new CurriculumReviewError(
      "forbidden",
      "The actor role is not permitted to perform this curriculum review action.",
    );
  }
}

function requireStatus(record: CurriculumReviewRecord, statuses: VerificationStatus[]): void {
  if (!statuses.includes(record.verificationStatus)) {
    throw new CurriculumReviewError(
      "invalid_transition",
      `Action is not allowed while the document is in the "${record.verificationStatus}" state.`,
    );
  }
}

function appendEvent(
  record: CurriculumReviewRecord,
  command: CurriculumReviewCommand,
  nextStatus: VerificationStatus,
  updates: Partial<Omit<CurriculumReviewRecord, "document" | "auditTrail">> = {},
): CurriculumReviewRecord {
  const event: CurriculumReviewEvent = {
    eventId: command.eventId,
    action: command.type,
    actorId: command.actor.id,
    actorRole: command.actor.role,
    fromStatus: record.verificationStatus,
    toStatus: nextStatus,
    occurredAt: command.occurredAt,
    ...(command.note ? { note: command.note } : {}),
    ...("reason" in command ? { note: command.reason } : {}),
  };

  const nextRecord = {
    ...record,
    ...updates,
    verificationStatus: nextStatus,
    updatedAt: command.occurredAt,
    auditTrail: [...record.auditTrail, event],
  };

  const validated = curriculumReviewRecordSchema.safeParse(nextRecord);
  if (!validated.success) {
    throw new CurriculumReviewError("invalid_record", "The review action would produce an invalid record.");
  }
  return validated.data;
}

/**
 * Create an immutable review record when an official curriculum document is
 * first detected. The actor must come from trusted server-side identity or an
 * internal system workflow; this module does not authenticate users.
 */
export function createCurriculumReviewRecord(
  input: CreateCurriculumReviewRecordInput,
): CurriculumReviewRecord {
  const parsedDocument = curriculumReviewDocumentSchema.safeParse(input.document);
  const parsedActor = curriculumReviewActorSchema.safeParse(input.actor);
  const parsedEvent = curriculumReviewEventSchema.safeParse({
    eventId: input.eventId,
    action: "detected",
    actorId: input.actor.id,
    actorRole: input.actor.role,
    fromStatus: null,
    toStatus: "detected",
    occurredAt: input.occurredAt,
  });

  if (!parsedDocument.success || !parsedActor.success || !parsedEvent.success) {
    throw new CurriculumReviewError("invalid_command", "The initial curriculum review record is invalid.");
  }
  requireRole(parsedActor.data, ["system", "administrator"]);

  return curriculumReviewRecordSchema.parse({
    document: parsedDocument.data,
    verificationStatus: "detected",
    createdAt: input.occurredAt,
    updatedAt: input.occurredAt,
    auditTrail: [parsedEvent.data],
  });
}

/**
 * Apply one validated workflow command. The returned record is a new value;
 * the original record and its audit events remain unchanged.
 *
 * Important: actor roles are trusted claims only when supplied by a real
 * authentication/authorization boundary. Never accept them directly from a
 * browser request body.
 */
export function applyCurriculumReviewCommand(
  existingRecord: CurriculumReviewRecord,
  untrustedCommand: unknown,
): CurriculumReviewRecord {
  const parsedRecord = curriculumReviewRecordSchema.safeParse(existingRecord);
  if (!parsedRecord.success) {
    throw new CurriculumReviewError("invalid_record", "The existing curriculum review record is invalid.");
  }

  const parsedCommand = curriculumReviewCommandSchema.safeParse(untrustedCommand);
  if (!parsedCommand.success) {
    throw new CurriculumReviewError("invalid_command", "The curriculum review command is invalid.");
  }

  const record = parsedRecord.data;
  const command = parsedCommand.data as CurriculumReviewCommand;

  if (record.auditTrail.some((event) => event.eventId === command.eventId)) {
    throw new CurriculumReviewError("duplicate_event", "This audit event ID has already been used.");
  }
  if (Date.parse(command.occurredAt) < Date.parse(record.updatedAt)) {
    throw new CurriculumReviewError("invalid_command", "A review event cannot predate the record's latest event.");
  }

  switch (command.type) {
    case "retrieve":
      requireStatus(record, ["detected"]);
      requireRole(command.actor, ["system", "administrator"]);
      if (command.retrieval.retrievedAt !== command.occurredAt) {
        throw new CurriculumReviewError("invalid_command", "The retrieval event time must match retrievedAt.");
      }
      return appendEvent(record, command, "retrieved", { retrieval: command.retrieval });

    case "extract":
      requireStatus(record, ["retrieved"]);
      requireRole(command.actor, ["system", "administrator"]);
      return appendEvent(record, command, "extracted", {
        extraction: command.extraction,
        extractionError: undefined,
      });

    case "extraction_failed":
      requireStatus(record, ["retrieved"]);
      requireRole(command.actor, ["system", "administrator"]);
      return appendEvent(record, command, "extraction_failed", {
        extraction: undefined,
        extractionError: command.reason,
      });

    case "submit_for_validation":
      requireStatus(record, ["extracted"]);
      if (!record.extraction || record.extraction.extractionStatus !== "complete") {
        throw new CurriculumReviewError(
          "incomplete_extraction",
          "A partial extraction must be reprocessed before it can enter validation.",
        );
      }
      requireRole(command.actor, ["reviewer", "administrator"]);
      return appendEvent(record, command, "awaiting_validation", {
        extractionError: undefined,
      });

    case "validate":
      requireStatus(record, ["awaiting_validation"]);
      requireRole(command.actor, ["reviewer", "administrator"]);
      return appendEvent(record, command, "validated", {
        reviewerId: command.actor.id,
        rejectionReason: undefined,
      });

    case "request_reprocessing":
      requireStatus(record, ["extracted", "extraction_failed", "awaiting_validation", "awaiting_approval", "rejected"]);
      requireRole(command.actor, ["reviewer", "administrator"]);
      return appendEvent(record, command, "retrieved", {
        extraction: undefined,
        extractionError: undefined,
        reviewerId: undefined,
        approvedBy: undefined,
        publishedBy: undefined,
        publishedAt: undefined,
        rejectionReason: undefined,
        archivedAt: undefined,
      });

    case "submit_for_approval":
      requireStatus(record, ["validated"]);
      requireRole(command.actor, ["reviewer", "administrator"]);
      return appendEvent(record, command, "awaiting_approval");

    case "approve":
      requireStatus(record, ["awaiting_approval"]);
      requireRole(command.actor, ["administrator"]);
      return appendEvent(record, command, "approved", {
        approvedBy: command.actor.id,
      });

    case "reject":
      requireStatus(record, ["awaiting_validation", "awaiting_approval"]);
      requireRole(command.actor, ["reviewer", "administrator"]);
      return appendEvent(record, command, "rejected", {
        rejectionReason: command.reason,
        approvedBy: undefined,
      });

    case "publish":
      requireStatus(record, ["approved"]);
      requireRole(command.actor, ["administrator"]);
      return appendEvent(record, command, "published", {
        publishedBy: command.actor.id,
        publishedAt: command.occurredAt,
      });

    case "archive":
      requireStatus(record, [
        "detected",
        "retrieved",
        "extracted",
        "extraction_failed",
        "awaiting_validation",
        "validated",
        "awaiting_approval",
        "approved",
        "published",
        "rejected",
      ]);
      requireRole(command.actor, ["administrator"]);
      return appendEvent(record, command, "archived", {
        archivedAt: command.occurredAt,
      });

    default: {
      const exhaustive: never = command;
      throw new CurriculumReviewError("invalid_command", `Unsupported action: ${String(exhaustive)}`);
    }
  }
}
