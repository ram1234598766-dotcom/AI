import { describe, expect, it } from "vitest";
import {
  CurriculumReviewError,
  applyCurriculumReviewCommand,
  createCurriculumReviewRecord,
  type CurriculumReviewCommand,
  type CurriculumReviewRecord,
} from "../../src/domain/curriculum-review";

const initialTime = "2026-11-29T12:00:00.000Z";
const sourceDocument = {
  id: "cbse-curriculum-2026-27",
  title: "Official curriculum document",
  sourceUrl: "https://cbseacademic.nic.in/curriculum.html",
  academicSession: "2026–27",
  documentType: "curriculum" as const,
};

function createRecord(): CurriculumReviewRecord {
  return createCurriculumReviewRecord({
    document: sourceDocument,
    eventId: "event-detected",
    occurredAt: initialTime,
    actor: { id: "ingestion-service", role: "system" },
  });
}

function command(
  type: CurriculumReviewCommand["type"],
  extra: Record<string, unknown> = {},
  actor: { id: string; role: "system" | "reviewer" | "administrator" } = {
    id: "ingestion-service",
    role: "system",
  },
  minute = 1,
): unknown {
  return {
    type,
    eventId: `event-${minute}-${type}`,
    occurredAt: `2026-11-29T12:${String(minute).padStart(2, "0")}:00.000Z`,
    actor,
    ...extra,
  };
}

function retrieved(record: CurriculumReviewRecord): CurriculumReviewRecord {
  return applyCurriculumReviewCommand(record, command("retrieve", {
    retrieval: {
      finalUrl: "https://cbseacademic.nic.in/curriculum.pdf",
      retrievedAt: "2026-11-29T12:01:00.000Z",
      contentSha256: "a".repeat(64),
      byteLength: 1024,
      contentType: "application/pdf",
    },
  }));
}

function extracted(
  record: CurriculumReviewRecord,
  partial = false,
): CurriculumReviewRecord {
  return applyCurriculumReviewCommand(record, command("extract", {
    extraction: {
      extractionMethod: "pdfjs_text_layer",
      pageCount: 10,
      textPageCount: partial ? 9 : 10,
      noTextLayerPageCount: partial ? 1 : 0,
      extractionStatus: partial ? "partial" : "complete",
      reviewFlags: partial ? ["Page 5 has no selectable text."] : [],
    },
  }, { id: "ingestion-service", role: "system" }, 2));
}

function readyForValidation(): CurriculumReviewRecord {
  return extracted(retrieved(createRecord()));
}

function advance(
  record: CurriculumReviewRecord,
  type: CurriculumReviewCommand["type"],
  actor: { id: string; role: "system" | "reviewer" | "administrator" },
  minute: number,
): CurriculumReviewRecord {
  return applyCurriculumReviewCommand(record, command(type, {}, actor, minute));
}

describe("curriculum review and publication state machine", () => {
  it("creates a detected record with an immutable first audit event", () => {
    const record = createRecord();
    expect(record.verificationStatus).toBe("detected");
    expect(record.auditTrail).toHaveLength(1);
    expect(record.auditTrail[0]?.action).toBe("detected");
    expect(record.auditTrail[0]?.fromStatus).toBeNull();
  });

  it("rejects a detected record with an unapproved source URL", () => {
    expect(() => createCurriculumReviewRecord({
      document: { ...sourceDocument, sourceUrl: "https://example.com/cbse.pdf" },
      eventId: "event-invalid",
      occurredAt: initialTime,
      actor: { id: "ingestion-service", role: "system" },
    })).toThrow(CurriculumReviewError);
  });

  it("requires trusted actor role for creating the initial record", () => {
    expect(() => createCurriculumReviewRecord({
      document: sourceDocument,
      eventId: "event-student",
      occurredAt: initialTime,
      actor: { id: "student-1", role: "reviewer" },
    })).toThrowError(expect.objectContaining({ code: "forbidden" }));
  });

  it("moves through retrieval and extraction while preserving provenance and page counts", () => {
    const record = extracted(retrieved(createRecord()));
    expect(record.verificationStatus).toBe("extracted");
    expect(record.retrieval?.contentSha256).toBe("a".repeat(64));
    expect(record.extraction?.pageCount).toBe(10);
    expect(record.auditTrail).toHaveLength(3);
  });

  it("does not allow a partial extraction into the validation queue", () => {
    const partial = extracted(retrieved(createRecord()), true);
    expect(partial.verificationStatus).toBe("extracted");
    expect(partial.extraction?.extractionStatus).toBe("partial");
    expect(() => applyCurriculumReviewCommand(
      partial,
      command("submit_for_validation", {}, { id: "reviewer-1", role: "reviewer" }, 3),
    )).toThrowError(expect.objectContaining({ code: "incomplete_extraction" }));
  });

  it("requires page counts to account for every source page", () => {
    const record = retrieved(createRecord());
    expect(() => applyCurriculumReviewCommand(record, command("extract", {
      extraction: {
        extractionMethod: "pdfjs_text_layer",
        pageCount: 10,
        textPageCount: 8,
        noTextLayerPageCount: 1,
        extractionStatus: "partial",
        reviewFlags: ["A page is not accounted for."],
      },
    }, { id: "ingestion-service", role: "system" }, 2))).toThrow(CurriculumReviewError);
  });

  it("allows a reviewer to validate and an administrator to approve and publish", () => {
    let record = readyForValidation();
    record = advance(record, "submit_for_validation", { id: "reviewer-1", role: "reviewer" }, 3);
    record = advance(record, "validate", { id: "reviewer-1", role: "reviewer" }, 4);
    expect(record.verificationStatus).toBe("validated");
    expect(record.reviewerId).toBe("reviewer-1");

    record = advance(record, "submit_for_approval", { id: "reviewer-1", role: "reviewer" }, 5);
    record = advance(record, "approve", { id: "admin-1", role: "administrator" }, 6);
    expect(record.verificationStatus).toBe("approved");
    expect(record.approvedBy).toBe("admin-1");

    record = advance(record, "publish", { id: "admin-1", role: "administrator" }, 7);
    expect(record.verificationStatus).toBe("published");
    expect(record.publishedBy).toBe("admin-1");
    expect(record.publishedAt).toBe("2026-11-29T12:07:00.000Z");
    expect(record.auditTrail).toHaveLength(8);
  });

  it("prevents reviewers from approving or publishing", () => {
    let record = readyForValidation();
    record = advance(record, "submit_for_validation", { id: "reviewer-1", role: "reviewer" }, 3);
    record = advance(record, "validate", { id: "reviewer-1", role: "reviewer" }, 4);
    record = advance(record, "submit_for_approval", { id: "reviewer-1", role: "reviewer" }, 5);
    expect(() => advance(record, "approve", { id: "reviewer-1", role: "reviewer" }, 6))
      .toThrowError(expect.objectContaining({ code: "forbidden" }));
  });

  it("requires a reason when rejecting a record", () => {
    const record = advance(readyForValidation(), "submit_for_validation", {
      id: "reviewer-1",
      role: "reviewer",
    }, 3);
    expect(() => applyCurriculumReviewCommand(record, command("reject", {
      reason: "   ",
    }, { id: "reviewer-1", role: "reviewer" }, 4))).toThrow(CurriculumReviewError);
  });

  it("retains the rejection reason and supports a reviewed reprocessing request", () => {
    let record = advance(readyForValidation(), "submit_for_validation", {
      id: "reviewer-1",
      role: "reviewer",
    }, 3);
    record = applyCurriculumReviewCommand(record, command("reject", {
      reason: "The source pages are unclear.",
    }, { id: "reviewer-1", role: "reviewer" }, 4));
    expect(record.verificationStatus).toBe("rejected");
    expect(record.rejectionReason).toBe("The source pages are unclear.");

    const reprocessing = applyCurriculumReviewCommand(record, command("request_reprocessing", {
      note: "Please re-run extraction with the reviewed source.",
    }, { id: "reviewer-1", role: "reviewer" }, 5));
    expect(reprocessing.verificationStatus).toBe("retrieved");
    expect(reprocessing.extraction).toBeUndefined();
    expect(reprocessing.reviewerId).toBeUndefined();
    expect(reprocessing.rejectionReason).toBeUndefined();
    expect(reprocessing.auditTrail.at(-1)?.note).toContain("re-run extraction");
  });

  it("records an extraction failure and requires reprocessing before another attempt", () => {
    let record = retrieved(createRecord());
    record = applyCurriculumReviewCommand(record, command("extraction_failed", {
      reason: "The PDF parser could not read the source file.",
    }, { id: "ingestion-service", role: "system" }, 2));
    expect(record.verificationStatus).toBe("extraction_failed");
    expect(record.extractionError).toContain("could not read");
    record = applyCurriculumReviewCommand(record, command("request_reprocessing", {
      note: "Retry after the source is checked.",
    }, { id: "admin-1", role: "administrator" }, 3));
    expect(record.verificationStatus).toBe("retrieved");
    expect(record.extractionError).toBeUndefined();
  });

  it("archives a record and prevents further transitions", () => {
    const record = createRecord();
    const archived = applyCurriculumReviewCommand(record, command("archive", {
      note: "This detected candidate is no longer being processed.",
    }, { id: "admin-1", role: "administrator" }, 1));
    expect(archived.verificationStatus).toBe("archived");
    expect(archived.archivedAt).toBe("2026-11-29T12:01:00.000Z");
    expect(() => applyCurriculumReviewCommand(
      archived,
      command("request_reprocessing", {
        note: "Attempt to reopen an archived item.",
      }, { id: "admin-1", role: "administrator" }, 2),
    )).toThrowError(expect.objectContaining({ code: "invalid_transition" }));
  });

  it("prevents duplicate audit event IDs and out-of-order events", () => {
    const record = retrieved(createRecord());
    const repeatedEvent = command("extract", {
      extraction: {
        extractionMethod: "pdfjs_text_layer",
        pageCount: 1,
        textPageCount: 1,
        noTextLayerPageCount: 0,
        extractionStatus: "complete",
        reviewFlags: [],
      },
    }, { id: "ingestion-service", role: "system" }, 2) as Record<string, unknown>;
    repeatedEvent.eventId = "event-1-retrieve";
    expect(() => applyCurriculumReviewCommand(record, repeatedEvent))
      .toThrowError(expect.objectContaining({ code: "duplicate_event" }));

    expect(() => applyCurriculumReviewCommand(record, {
      ...command("extract", {
        extraction: {
          extractionMethod: "pdfjs_text_layer",
          pageCount: 1,
          textPageCount: 1,
          noTextLayerPageCount: 0,
          extractionStatus: "complete",
          reviewFlags: [],
        },
      }, { id: "ingestion-service", role: "system" }, 0),
      eventId: "event-earlier",
    })).toThrowError(expect.objectContaining({ code: "invalid_command" }));
  });

  it("does not mutate the original record or audit trail when applying a command", () => {
    const record = createRecord();
    const next = retrieved(record);
    expect(record.verificationStatus).toBe("detected");
    expect(record.auditTrail).toHaveLength(1);
    expect(next.verificationStatus).toBe("retrieved");
    expect(next.auditTrail).toHaveLength(2);
  });
});
