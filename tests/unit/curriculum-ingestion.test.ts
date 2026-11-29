import { describe, expect, it } from "vitest";
import {
  ALLOWED_CURRICULUM_MIME_TYPES,
  MAX_CURRICULUM_DOCUMENT_BYTES,
  curriculumIngestionCandidateSchema,
  sha256Hex,
  validateRetrievedDocument,
} from "../../src/domain/curriculum-ingestion";

const validCandidate = {
  sourceUrl: "https://cbseacademic.nic.in/curriculum/curriculum_2026.html",
  academicSession: "2026–27",
  documentType: "curriculum" as const,
  title: "CBSE curriculum document",
};

const validResponse = {
  requestedUrl: validCandidate.sourceUrl,
  finalUrl: "https://cbseacademic.nic.in/files/curriculum-2026.pdf",
  httpStatus: 200,
  contentType: "application/pdf; charset=binary",
  declaredContentLength: 1024,
  actualByteLength: 1024,
};

describe("curriculum document ingestion guards", () => {
  it("accepts a candidate only from the official HTTPS source catalogue", () => {
    expect(curriculumIngestionCandidateSchema.safeParse(validCandidate).success).toBe(true);
    expect(curriculumIngestionCandidateSchema.safeParse({
      ...validCandidate,
      sourceUrl: "https://example.com/fake-cbse.pdf",
    }).success).toBe(false);
    expect(curriculumIngestionCandidateSchema.safeParse({
      ...validCandidate,
      sourceUrl: "http://cbseacademic.nic.in/fake.pdf",
    }).success).toBe(false);
  });

  it("accepts a bounded official PDF response", () => {
    const result = validateRetrievedDocument(validResponse);
    expect(result.allowed).toBe(true);
    expect(result.normalizedContentType).toBe("application/pdf");
    expect(result.reasons).toEqual([]);
  });

  it("rejects redirects that leave the official source catalogue", () => {
    const result = validateRetrievedDocument({
      ...validResponse,
      finalUrl: "https://attacker.example/collect.pdf",
    });
    expect(result.allowed).toBe(false);
    expect(result.reasons).toContain("The final URL or redirect target is not on an approved official HTTPS domain.");
  });

  it("rejects non-success, unsupported MIME types and empty responses", () => {
    expect(validateRetrievedDocument({ ...validResponse, httpStatus: 302 }).allowed).toBe(false);
    expect(validateRetrievedDocument({ ...validResponse, contentType: "application/zip" }).allowed).toBe(false);
    expect(validateRetrievedDocument({ ...validResponse, actualByteLength: 0, declaredContentLength: 0 }).allowed).toBe(false);
  });

  it("rejects content that exceeds the size limit or does not match the declared length", () => {
    expect(validateRetrievedDocument({
      ...validResponse,
      declaredContentLength: MAX_CURRICULUM_DOCUMENT_BYTES + 1,
      actualByteLength: MAX_CURRICULUM_DOCUMENT_BYTES + 1,
    }).allowed).toBe(false);
    expect(validateRetrievedDocument({
      ...validResponse,
      declaredContentLength: 100,
      actualByteLength: 1024,
    }).allowed).toBe(false);
  });

  it("keeps the allowed content types narrow", () => {
    expect(ALLOWED_CURRICULUM_MIME_TYPES).toEqual(["application/pdf", "text/plain"]);
  });

  it("calculates a deterministic SHA-256 hash for downloaded bytes", async () => {
    const hash = await sha256Hex(new TextEncoder().encode("hello"));
    expect(hash).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });
});
