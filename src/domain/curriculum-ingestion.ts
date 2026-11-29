import { z } from "zod";
import { isOfficialCurriculumUrl } from "./curriculum";

export const MAX_CURRICULUM_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const ALLOWED_CURRICULUM_MIME_TYPES = [
  "application/pdf",
  "text/plain",
] as const;

export const curriculumIngestionCandidateSchema = z.object({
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
  title: z.string().trim().min(1).max(300),
}).superRefine((candidate, context) => {
  if (!isOfficialCurriculumUrl(candidate.sourceUrl)) {
    context.addIssue({
      code: "custom",
      path: ["sourceUrl"],
      message: "Only approved official CBSE or NCERT HTTPS domains may be ingested.",
    });
  }
});

export type CurriculumIngestionCandidate = z.infer<typeof curriculumIngestionCandidateSchema>;

export interface RetrievedDocumentMetadata {
  requestedUrl: string;
  finalUrl: string;
  httpStatus: number;
  contentType: string;
  declaredContentLength?: number;
  actualByteLength: number;
}

export interface IngestionValidationResult {
  allowed: boolean;
  normalizedContentType: string;
  reasons: string[];
}

/**
 * Validate a completed retrieval before extraction or persistence.
 * Callers must disable automatic redirects and validate every redirect hop
 * using isOfficialCurriculumUrl before requesting its Location target.
 * This module does not perform network requests itself.
 */
export function validateRetrievedDocument(
  metadata: RetrievedDocumentMetadata,
  maxBytes = MAX_CURRICULUM_DOCUMENT_BYTES,
): IngestionValidationResult {
  const reasons: string[] = [];
  const normalizedContentType = metadata.contentType.split(";")[0].trim().toLowerCase();

  if (!isOfficialCurriculumUrl(metadata.requestedUrl)) {
    reasons.push("The requested URL is not on an approved official HTTPS domain.");
  }
  if (!isOfficialCurriculumUrl(metadata.finalUrl)) {
    reasons.push("The final URL or redirect target is not on an approved official HTTPS domain.");
  }
  if (metadata.httpStatus !== 200) {
    reasons.push(`Expected HTTP 200 but received ${metadata.httpStatus}.`);
  }
  if (!ALLOWED_CURRICULUM_MIME_TYPES.includes(normalizedContentType as typeof ALLOWED_CURRICULUM_MIME_TYPES[number])) {
    reasons.push("The retrieved content type is not an allowed PDF or plain-text document.");
  }
  if (!Number.isSafeInteger(metadata.actualByteLength) || metadata.actualByteLength < 1) {
    reasons.push("The retrieved document is empty or has an invalid byte length.");
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    reasons.push("The configured maximum document size is invalid.");
  } else if (metadata.actualByteLength > maxBytes) {
    reasons.push(`The retrieved document exceeds the ${maxBytes}-byte size limit.`);
  }
  if (metadata.declaredContentLength !== undefined) {
    if (!Number.isSafeInteger(metadata.declaredContentLength) || metadata.declaredContentLength < 0) {
      reasons.push("The declared content length is invalid.");
    } else if (metadata.declaredContentLength > maxBytes) {
      reasons.push("The declared content length exceeds the configured size limit.");
    } else if (metadata.declaredContentLength !== metadata.actualByteLength) {
      reasons.push("The declared and received content lengths do not match.");
    }
  }

  return {
    allowed: reasons.length === 0,
    normalizedContentType,
    reasons,
  };
}

/** Calculate a stable SHA-256 digest for the exact downloaded bytes. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}
