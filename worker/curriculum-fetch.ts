import { isOfficialCurriculumUrl } from "../src/domain/curriculum";
import {
  MAX_CURRICULUM_DOCUMENT_BYTES,
  sha256Hex,
  validateRetrievedDocument,
  type RetrievedDocumentMetadata,
} from "../src/domain/curriculum-ingestion";

export interface FetchOfficialDocumentOptions {
  maxBytes?: number;
  maxRedirects?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface FetchedOfficialDocument {
  metadata: RetrievedDocumentMetadata;
  bytes: Uint8Array;
  sha256: string;
}

export class CurriculumFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CurriculumFetchError";
  }
}

function validateFetchTarget(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CurriculumFetchError("The document URL is invalid.");
  }

  if (
    !isOfficialCurriculumUrl(url.href)
    || url.username.length > 0
    || url.password.length > 0
    || (url.port.length > 0 && url.port !== "443")
  ) {
    throw new CurriculumFetchError("Only approved official CBSE/NCERT HTTPS URLs may be fetched.");
  }
  return url;
}

function parseContentLength(value: string | null, maxBytes: number): number | undefined {
  if (value === null) return undefined;
  if (!/^\d+$/u.test(value)) {
    throw new CurriculumFetchError("The server returned an invalid Content-Length header.");
  }
  const length = Number(value);
  if (!Number.isSafeInteger(length)) {
    throw new CurriculumFetchError("The server returned an unsafe Content-Length value.");
  }
  if (length > maxBytes) {
    throw new CurriculumFetchError("The document is larger than the configured size limit.");
  }
  return length;
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!response.body) {
    throw new CurriculumFetchError("The document response has no body.");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new CurriculumFetchError("The streamed document exceeded the configured size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function validateFileSignature(bytes: Uint8Array, contentType: string): void {
  if (contentType === "application/pdf") {
    const signature = new TextDecoder().decode(bytes.subarray(0, 5));
    if (signature !== "%PDF-") {
      throw new CurriculumFetchError("The response declared PDF content but did not contain a PDF file signature.");
    }
    return;
  }

  if (contentType === "text/plain") {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new CurriculumFetchError("The plain-text document is not valid UTF-8.");
    }
  }
}

/**
 * Fetch a single official document on the server. Redirects are manual and
 * every destination is checked before another network request is made.
 * This function is not a public API endpoint and must only be called from
 * an authenticated, rate-limited curriculum administration workflow.
 */
export async function fetchOfficialCurriculumDocument(
  sourceUrl: string,
  options: FetchOfficialDocumentOptions = {},
): Promise<FetchedOfficialDocument> {
  const maxBytes = options.maxBytes ?? MAX_CURRICULUM_DOCUMENT_BYTES;
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const fetchImpl = options.fetchImpl ?? fetch;

  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new CurriculumFetchError("The maximum document size must be a positive safe integer.");
  }
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0 || maxRedirects > 5) {
    throw new CurriculumFetchError("The redirect limit must be between zero and five.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000) {
    throw new CurriculumFetchError("The request timeout must be between 100 and 60000 milliseconds.");
  }

  let currentUrl = validateFetchTarget(sourceUrl);
  let redirectCount = 0;
  let response: Response;

  while (true) {
    try {
      response = await fetchImpl(currentUrl.href, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: "application/pdf, text/plain;q=0.9",
          "accept-encoding": "identity",
        },
      });
    } catch {
      throw new CurriculumFetchError("The official document request failed or timed out.");
    }

    const isRedirect = [301, 302, 303, 307, 308].includes(response.status);
    if (!isRedirect) break;

    if (redirectCount >= maxRedirects) {
      await response.body?.cancel();
      throw new CurriculumFetchError("The document exceeded the maximum redirect count.");
    }

    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) {
      throw new CurriculumFetchError("The server redirected without a Location header.");
    }

    let destination: URL;
    try {
      destination = new URL(location, currentUrl);
    } catch {
      throw new CurriculumFetchError("The redirect Location header is invalid.");
    }

    // Validate each hop before following it; do not let fetch auto-follow.
    currentUrl = validateFetchTarget(destination.href);
    redirectCount += 1;
  }

  if (response.status !== 200) {
    await response.body?.cancel();
    throw new CurriculumFetchError(`Expected HTTP 200 but received ${response.status}.`);
  }

  const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const declaredContentLength = parseContentLength(response.headers.get("content-length"), maxBytes);
  const bytes = await readBoundedBody(response, maxBytes);

  const metadata: RetrievedDocumentMetadata = {
    requestedUrl: sourceUrl,
    finalUrl: currentUrl.href,
    httpStatus: response.status,
    contentType,
    declaredContentLength,
    actualByteLength: bytes.byteLength,
  };
  const validation = validateRetrievedDocument(metadata, maxBytes);
  if (!validation.allowed) {
    throw new CurriculumFetchError(validation.reasons.join(" "));
  }
  validateFileSignature(bytes, validation.normalizedContentType);

  return {
    metadata,
    bytes,
    sha256: await sha256Hex(bytes),
  };
}
