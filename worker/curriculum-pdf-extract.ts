import { extractText, extractTextItems, getDocumentProxy } from "unpdf";
import { MAX_CURRICULUM_DOCUMENT_BYTES } from "../src/domain/curriculum-ingestion";

export type CurriculumPdfPageStatus = "text_extracted" | "no_text_layer";

export interface CurriculumPdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  direction: string;
  hasLineBreak: boolean;
}

export interface CurriculumPdfPage {
  /** One-based source PDF page number. */
  pageNumber: number;
  text: string;
  characterCount: number;
  status: CurriculumPdfPageStatus;
  /** Positioned text spans are retained to support later table/layout review. */
  textItems: CurriculumPdfTextItem[];
}

export interface CurriculumPdfExtractionResult {
  pageCount: number;
  pages: CurriculumPdfPage[];
  extractionMethod: "pdfjs_text_layer";
  extractionStatus: "complete" | "partial";
  reviewFlags: string[];
  extractedCharacterCount: number;
}

export interface CurriculumPdfExtractionOptions {
  maxBytes?: number;
  maxPages?: number;
  maxCharacters?: number;
}

export type CurriculumPdfExtractionErrorCode =
  | "invalid_pdf"
  | "empty_pdf"
  | "file_too_large"
  | "too_many_pages"
  | "text_limit_exceeded"
  | "extraction_failed";

export class CurriculumPdfExtractionError extends Error {
  constructor(
    public readonly code: CurriculumPdfExtractionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CurriculumPdfExtractionError";
  }
}

const DEFAULT_MAX_PAGES = 300;
const DEFAULT_MAX_EXTRACTED_CHARACTERS = 3_000_000;

function hasPdfSignature(bytes: Uint8Array): boolean {
  return new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
}

function buildPageText(items: CurriculumPdfTextItem[]): string {
  let currentLine = "";
  const lines: string[] = [];

  for (const item of items) {
    currentLine += item.text;
    if (item.hasLineBreak) {
      lines.push(currentLine);
      currentLine = "";
    }
  }

  if (currentLine.length > 0) lines.push(currentLine);
  return lines.join("\n").replace(/\r\n?/gu, "\n").trim();
}

/**
 * Extract the selectable text layer from a previously retrieved official PDF.
 *
 * This helper does not fetch, persist, approve, or publish curriculum data.
 * Pages without a selectable text layer are retained and flagged for review;
 * OCR is deliberately not claimed or performed here.
 *
 * PDF parsing is CPU-heavy. Do not expose this through a public request route.
 * On Workers Free (10 ms CPU/request), real curriculum PDFs should be processed
 * in a browser/isolated job environment or an adequately provisioned runtime.
 */
export async function extractCurriculumPdf(
  input: Uint8Array,
  options: CurriculumPdfExtractionOptions = {},
): Promise<CurriculumPdfExtractionResult> {
  const maxBytes = options.maxBytes ?? MAX_CURRICULUM_DOCUMENT_BYTES;
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const maxCharacters = options.maxCharacters ?? DEFAULT_MAX_EXTRACTED_CHARACTERS;

  if (input.byteLength === 0) {
    throw new CurriculumPdfExtractionError("empty_pdf", "The PDF file is empty.");
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1
    || !Number.isSafeInteger(maxPages) || maxPages < 1
    || !Number.isSafeInteger(maxCharacters) || maxCharacters < 1) {
    throw new CurriculumPdfExtractionError(
      "extraction_failed",
      "PDF extraction limits must be positive safe integers.",
    );
  }
  if (input.byteLength > maxBytes) {
    throw new CurriculumPdfExtractionError(
      "file_too_large",
      "The PDF exceeds the configured extraction size limit.",
    );
  }
  if (!hasPdfSignature(input)) {
    throw new CurriculumPdfExtractionError(
      "invalid_pdf",
      "The supplied bytes do not have a valid PDF signature.",
    );
  }

  // Give PDF.js an owned copy so parsing cannot detach the caller's buffer.
  const bytes = new Uint8Array(input.byteLength);
  bytes.set(input);

  try {
    const document = await getDocumentProxy(bytes);
    const pageCount = document.numPages;

    if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
      throw new CurriculumPdfExtractionError(
        "extraction_failed",
        "The PDF parser did not return a valid page count.",
      );
    }
    if (pageCount > maxPages) {
      throw new CurriculumPdfExtractionError(
        "too_many_pages",
        `The PDF contains ${pageCount} pages; the configured limit is ${maxPages}.`,
      );
    }

    // Use PDF.js's text reconstruction for page text so spacing and line
    // breaks survive when a PDF stores words in separate positioned runs.
    const extractedText = await extractText(document, { mergePages: false });
    const pageTexts = Array.isArray(extractedText.text)
      ? extractedText.text
      : [extractedText.text];
    const extractedItems = await extractTextItems(document);

    const reviewFlags: string[] = [];
    if (
      extractedText.totalPages !== pageCount
      || extractedItems.totalPages !== pageCount
      || pageTexts.length !== pageCount
      || extractedItems.items.length !== pageCount
    ) {
      reviewFlags.push("The parser returned a page count that did not match the PDF page tree.");
    }

    let extractedCharacterCount = 0;
    const pages: CurriculumPdfPage[] = Array.from({ length: pageCount }, (_, index) => {
      const sourceItems = extractedItems.items[index] ?? [];
      const textItems: CurriculumPdfTextItem[] = sourceItems.map((item) => ({
        text: item.str,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        fontSize: item.fontSize,
        fontFamily: item.fontFamily,
        direction: item.dir,
        hasLineBreak: item.hasEOL,
      }));
      const text = (pageTexts[index] ?? buildPageText(textItems))
        .replace(/\r\n?/gu, "\n")
        .trim();
      extractedCharacterCount += text.length;
      if (extractedCharacterCount > maxCharacters) {
        throw new CurriculumPdfExtractionError(
          "text_limit_exceeded",
          "The extracted PDF text exceeds the configured character limit.",
        );
      }

      return {
        pageNumber: index + 1,
        text,
        characterCount: text.length,
        status: text.length > 0 ? "text_extracted" : "no_text_layer",
        textItems,
      };
    });

    const pagesWithoutText = pages.filter((page) => page.status === "no_text_layer");
    if (pagesWithoutText.length > 0) {
      reviewFlags.push(
        `${pagesWithoutText.length} page(s) contain no selectable text; they may be blank, image-only, or need another extraction method.`,
      );
    }

    return {
      pageCount,
      pages,
      extractionMethod: "pdfjs_text_layer",
      extractionStatus: reviewFlags.length === 0 ? "complete" : "partial",
      reviewFlags,
      extractedCharacterCount,
    };
  } catch (error) {
    if (error instanceof CurriculumPdfExtractionError) throw error;
    throw new CurriculumPdfExtractionError(
      "extraction_failed",
      "The PDF text layer could not be extracted. The source document remains unchanged.",
    );
  }
}
