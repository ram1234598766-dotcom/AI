import { describe, expect, it } from "vitest";
import {
  CurriculumPdfExtractionError,
  extractCurriculumPdf,
} from "../../worker/curriculum-pdf-extract";

function createPdf(pageStreams: string[]): Uint8Array {
  const pageObjectIds = pageStreams.map((_, index) => 4 + (index * 2));
  const objects = new Map<number, string>();

  objects.set(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objects.set(
    2,
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageStreams.length} >>`,
  );
  objects.set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  pageStreams.forEach((stream, index) => {
    const pageObjectId = pageObjectIds[index]!;
    const streamObjectId = pageObjectId + 1;
    objects.set(
      pageObjectId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamObjectId} 0 R >>`,
    );
    const byteLength = new TextEncoder().encode(stream).byteLength;
    objects.set(
      streamObjectId,
      `<< /Length ${byteLength} >>\nstream\n${stream}\nendstream`,
    );
  });

  const maxObjectId = Math.max(...objects.keys());
  let source = "%PDF-1.7\n";
  const offsets = new Map<number, number>();

  for (let id = 1; id <= maxObjectId; id += 1) {
    offsets.set(id, new TextEncoder().encode(source).byteLength);
    source += `${id} 0 obj\n${objects.get(id) ?? ""}\nendobj\n`;
  }

  const xrefOffset = new TextEncoder().encode(source).byteLength;
  source += `xref\n0 ${maxObjectId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maxObjectId; id += 1) {
    source += `${String(offsets.get(id)).padStart(10, "0")} 00000 n \n`;
  }
  source += `trailer\n<< /Size ${maxObjectId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(source);
}

function textPage(value: string): string {
  return `BT /F1 12 Tf 72 720 Td (${value}) Tj ET`;
}

describe("official curriculum PDF text-layer extraction", () => {
  it("extracts page text with spacing and one-based page references", async () => {
    const bytes = createPdf([
      "BT /F1 12 Tf 72 720 Td (CBSE) Tj 40 0 Td (curriculum page one) Tj ET",
      textPage("NCERT curriculum page two"),
    ]);

    const result = await extractCurriculumPdf(bytes);
    expect(result.pageCount).toBe(2);
    expect(result.extractionStatus).toBe("complete");
    expect(result.pages.map((page) => page.pageNumber)).toEqual([1, 2]);
    expect(result.pages[0]?.text).toMatch(/CBSE\s+curriculum page one/u);
    expect(result.pages[1]?.text).toContain("NCERT curriculum page two");
    expect(result.pages[0]?.textItems[0]?.x).toBeTypeOf("number");
    expect(result.pages[0]?.status).toBe("text_extracted");
  });

  it("keeps pages with no text and marks the extraction partial for review", async () => {
    const bytes = createPdf([textPage("Page one"), "", textPage("Page three")]);

    const result = await extractCurriculumPdf(bytes);
    expect(result.pageCount).toBe(3);
    expect(result.pages.map((page) => page.pageNumber)).toEqual([1, 2, 3]);
    expect(result.pages[1]?.status).toBe("no_text_layer");
    expect(result.pages[1]?.text).toBe("");
    expect(result.extractionStatus).toBe("partial");
    expect(result.reviewFlags.join(" ")).toContain("no selectable text");
  });

  it("rejects bytes without a PDF signature", async () => {
    await expect(extractCurriculumPdf(new TextEncoder().encode("not a PDF")))
      .rejects.toMatchObject({ code: "invalid_pdf" });
  });

  it("rejects files that exceed the extraction byte limit", async () => {
    const bytes = createPdf([textPage("Size check")]);
    await expect(extractCurriculumPdf(bytes, { maxBytes: 8 }))
      .rejects.toMatchObject({ code: "file_too_large" });
  });

  it("checks the page limit before extracting page contents", async () => {
    const bytes = createPdf([textPage("One"), textPage("Two")]);
    await expect(extractCurriculumPdf(bytes, { maxPages: 1 }))
      .rejects.toMatchObject({ code: "too_many_pages" });
  });

  it("enforces the extracted-character limit", async () => {
    const bytes = createPdf([textPage("A longer text run")]);
    await expect(extractCurriculumPdf(bytes, { maxCharacters: 4 }))
      .rejects.toMatchObject({ code: "text_limit_exceeded" });
  });

  it("returns a stable error for malformed PDF content", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\nthis is not a valid PDF structure");
    await expect(extractCurriculumPdf(bytes))
      .rejects.toBeInstanceOf(CurriculumPdfExtractionError);
  });
});
