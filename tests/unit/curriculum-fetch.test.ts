import { describe, expect, it, vi } from "vitest";
import {
  CurriculumFetchError,
  fetchOfficialCurriculumDocument,
} from "../../worker/curriculum-fetch";

const sourceUrl = "https://cbseacademic.nic.in/curriculum/document.pdf";
const pdfBytes = new TextEncoder().encode("%PDF-1.7\nexample PDF bytes");

function makeFetch(responses: Response[]) {
  const mock = vi.fn<typeof fetch>();
  for (const response of responses) mock.mockResolvedValueOnce(response);
  return mock;
}

describe("server-side official curriculum fetch", () => {
  it("fetches a valid PDF and returns an exact-byte SHA-256", async () => {
    const fetchImpl = makeFetch([new Response(pdfBytes, {
      status: 200,
      headers: { "content-type": "application/pdf", "content-length": String(pdfBytes.byteLength) },
    })]);

    const result = await fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl });
    expect(result.metadata.finalUrl).toBe(sourceUrl);
    expect(result.metadata.actualByteLength).toBe(pdfBytes.byteLength);
    expect(result.sha256).toBe("1d56626076e14775577b57ff97449cba0bf7cd867a5acb1cfe3ce6f2bf27960a");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it("follows an official redirect only after validating the destination", async () => {
    const final = "https://ncert.nic.in/files/curriculum.pdf";
    const fetchImpl = makeFetch([
      new Response(null, { status: 302, headers: { location: final } }),
      new Response(pdfBytes, { status: 200, headers: { "content-type": "application/pdf" } }),
    ]);

    const result = await fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl });
    expect(result.metadata.finalUrl).toBe(final);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("blocks an off-domain redirect before fetching its target", async () => {
    const fetchImpl = makeFetch([
      new Response(null, { status: 302, headers: { location: "https://evil.example/file.pdf" } }),
    ]);
    await expect(fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl }))
      .rejects.toThrow("Only approved official CBSE/NCERT HTTPS URLs may be fetched.");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("blocks credentials embedded in an official hostname URL", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(fetchOfficialCurriculumDocument(
      "https://user:password@cbseacademic.nic.in/file.pdf",
      { fetchImpl },
    )).rejects.toThrow("Only approved official CBSE/NCERT HTTPS URLs may be fetched.");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects response bodies that exceed the streaming limit", async () => {
    const fetchImpl = makeFetch([new Response(pdfBytes, {
      status: 200,
      headers: { "content-type": "application/pdf" },
    })]);
    await expect(fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl, maxBytes: 8 }))
      .rejects.toThrow("The streamed document exceeded the configured size limit.");
  });

  it("rejects fake PDF content even when the response header claims PDF", async () => {
    const fetchImpl = makeFetch([new Response("not a pdf", {
      status: 200,
      headers: { "content-type": "application/pdf" },
    })]);
    await expect(fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl }))
      .rejects.toThrow("did not contain a PDF file signature");
  });

  it("rejects an excessive redirect chain", async () => {
    const fetchImpl = makeFetch([
      new Response(null, { status: 302, headers: { location: "/one.pdf" } }),
    ]);
    await expect(fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl, maxRedirects: 0 }))
      .rejects.toThrow("maximum redirect count");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects a non-200 final response", async () => {
    const fetchImpl = makeFetch([new Response("missing", { status: 404 })]);
    await expect(fetchOfficialCurriculumDocument(sourceUrl, { fetchImpl }))
      .rejects.toThrow("Expected HTTP 200 but received 404");
  });
});
