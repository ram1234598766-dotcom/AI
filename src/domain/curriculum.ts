import { z } from "zod";

export const OFFICIAL_CURRICULUM_SOURCES = [
  {
    id: "cbse-academic",
    label: "CBSE Academic",
    url: "https://cbseacademic.nic.in/",
    host: "cbseacademic.nic.in",
  },
  {
    id: "cbse-main",
    label: "CBSE",
    url: "https://www.cbse.gov.in/",
    host: "cbse.gov.in",
  },
  {
    id: "ncert",
    label: "NCERT",
    url: "https://ncert.nic.in/",
    host: "ncert.nic.in",
  },
] as const;

const trustedHosts = OFFICIAL_CURRICULUM_SOURCES.map((source) => source.host);

export function isOfficialCurriculumUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && trustedHosts.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    );
  } catch {
    return false;
  }
}

export const verificationStatusSchema = z.enum([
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
  "archived",
]);

export const curriculumDocumentSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(300),
  sourceUrl: z.string().url(),
  documentType: z.enum([
    "curriculum",
    "textbook",
    "circular",
    "sample_paper",
    "marking_scheme",
    "assessment",
  ]),
  academicSession: z.string().regex(/^\d{4}–\d{2}$/u),
  publishedAt: z.string().datetime().optional(),
  retrievedAt: z.string().datetime(),
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/iu),
  pageCount: z.number().int().positive().optional(),
  verificationStatus: verificationStatusSchema,
}).superRefine((document, context) => {
  if (!isOfficialCurriculumUrl(document.sourceUrl)) {
    context.addIssue({
      code: "custom",
      path: ["sourceUrl"],
      message: "Curriculum documents must originate from an approved official CBSE or NCERT domain.",
    });
  }
});

export const curriculumChapterSchema = z.object({
  id: z.string().min(1),
  curriculumId: z.string().min(1),
  title: z.string().min(1).max(300),
  chapterOrder: z.number().int().positive(),
  inclusionStatus: z.enum(["included", "deleted", "not_applicable", "unverified"]),
  chapterStatus: z.enum(["draft", "validated", "approved", "published"]),
  source: z.object({
    documentId: z.string().min(1),
    pageNumber: z.number().int().positive(),
    sectionReference: z.string().max(200).optional(),
  }),
});

export type VerificationStatus = z.infer<typeof verificationStatusSchema>;
export type CurriculumDocument = z.infer<typeof curriculumDocumentSchema>;
export type CurriculumChapter = z.infer<typeof curriculumChapterSchema>;

export interface PublicationDecision {
  allowed: boolean;
  reasons: string[];
}

/**
 * A curriculum chapter can only be published when both it and its source
 * document are approved, the source is on an official domain, and the cited
 * page exists within the retrieved document.
 */
export function validateChapterPublication(
  chapter: CurriculumChapter,
  document: CurriculumDocument,
): PublicationDecision {
  const reasons: string[] = [];

  if (chapter.source.documentId !== document.id) {
    reasons.push("The chapter source document ID does not match the supplied document.");
  }
  if (!["approved", "published"].includes(document.verificationStatus)) {
    reasons.push("The source document has not completed the approval process.");
  }
  if (!["approved", "published"].includes(chapter.chapterStatus)) {
    reasons.push("The chapter has not been approved for publication.");
  }
  if (chapter.inclusionStatus === "unverified") {
    reasons.push("The chapter inclusion status is unverified.");
  }
  if (!isOfficialCurriculumUrl(document.sourceUrl)) {
    reasons.push("The source URL is not on an approved official domain.");
  }
  if (document.pageCount === undefined) {
    reasons.push("The source document has no verified page count.");
  } else if (chapter.source.pageNumber > document.pageCount) {
    reasons.push("The cited page number is outside the source document.");
  }

  return { allowed: reasons.length === 0, reasons };
}
