import { describe, expect, it } from "vitest";
import {
  curriculumChapterSchema,
  curriculumDocumentSchema,
  isOfficialCurriculumUrl,
  validateChapterPublication,
  type CurriculumChapter,
  type CurriculumDocument,
} from "../../src/domain/curriculum";

const document: CurriculumDocument = {
  id: "cbse-2026-27",
  title: "Official curriculum document",
  sourceUrl: "https://cbseacademic.nic.in/",
  documentType: "curriculum",
  academicSession: "2026–27",
  retrievedAt: "2026-11-29T12:00:00.000Z",
  contentSha256: "a".repeat(64),
  pageCount: 120,
  verificationStatus: "approved",
};

const chapter: CurriculumChapter = {
  id: "chapter-1",
  curriculumId: "cbse-class-11-physics-2026-27",
  title: "Example chapter metadata",
  chapterOrder: 1,
  inclusionStatus: "included",
  chapterStatus: "approved",
  source: { documentId: document.id, pageNumber: 12, sectionReference: "Section 1" },
};

describe("curriculum source provenance", () => {
  it("recognizes only HTTPS URLs on the official CBSE/NCERT source domains", () => {
    expect(isOfficialCurriculumUrl("https://cbseacademic.nic.in/")).toBe(true);
    expect(isOfficialCurriculumUrl("https://ncert.nic.in/textbook.php")).toBe(true);
    expect(isOfficialCurriculumUrl("https://example.com/cbse")).toBe(false);
    expect(isOfficialCurriculumUrl("http://cbseacademic.nic.in/")).toBe(false);
  });

  it("rejects a document with a non-official source URL", () => {
    const result = curriculumDocumentSchema.safeParse({
      ...document,
      sourceUrl: "https://example.com/fake-curriculum.pdf",
    });
    expect(result.success).toBe(false);
  });

  it("validates chapter metadata without inventing any chapter list", () => {
    expect(curriculumChapterSchema.safeParse(chapter).success).toBe(true);
  });

  it("allows publication only with approved source provenance and an existing page", () => {
    expect(validateChapterPublication(chapter, document)).toEqual({ allowed: true, reasons: [] });
    const outOfRange = { ...chapter, source: { ...chapter.source, pageNumber: 121 } };
    expect(validateChapterPublication(outOfRange, document).allowed).toBe(false);
  });

  it("blocks unapproved and unverified curriculum records", () => {
    const unapprovedDocument = { ...document, verificationStatus: "validated" as const };
    const unverifiedChapter = { ...chapter, inclusionStatus: "unverified" as const };
    expect(validateChapterPublication(chapter, unapprovedDocument).allowed).toBe(false);
    expect(validateChapterPublication(unverifiedChapter, document).allowed).toBe(false);
  });
});
