# Curriculum document ingestion — safety contract

## Current implementation

The code is split into pure validation and isolated server-side primitives:

- `src/domain/curriculum-ingestion.ts` validates candidate metadata and completed retrieval metadata.
- `worker/curriculum-fetch.ts` downloads an official document with a bounded, redirect-aware fetch flow. It is not connected to a public route and must only be called from a future authenticated, rate-limited curriculum-admin workflow.
- `worker/curriculum-pdf-extract.ts` extracts the PDF text layer page by page using `unpdf` (serverless PDF.js). Each page keeps its one-based page number, text and positioned text spans. It is not connected to a public route or automatic publication path.

## Candidate allowlist

A candidate URL must use HTTPS and resolve to one of the approved CBSE/NCERT hosts (or a subdomain): `cbseacademic.nic.in`, `cbse.gov.in`, or `ncert.nic.in`. The fetcher additionally rejects embedded URL credentials and non-standard ports.

## Fetcher behavior

- Uses manual redirect handling; automatic redirect following is disabled.
- Resolves relative redirect `Location` values and validates every destination before requesting it.
- Allows at most three redirects by default (configurable only up to five).
- Uses a 15-second default timeout, configurable up to 60 seconds.
- Enforces a 25 MiB default maximum while streaming the response body; it does not rely on `Content-Length` alone.
- Accepts only PDF and UTF-8 plain-text content types.
- Verifies the PDF `%PDF-` signature and rejects invalid UTF-8 plain text.
- Computes SHA-256 over the exact received bytes.
- Does not use remote filenames as object keys and does not expose an ingestion API route.

## PDF extraction behavior

- Uses the MIT-licensed `unpdf` package, which wraps a serverless build of PDF.js for Cloudflare Workers and other JavaScript runtimes.
- Extracts the selectable text layer and preserves one record per source page, including pages with no extractable text.
- Stores text item positions, dimensions, font size, font family and line-break hints so later review can investigate layout and tables.
- Applies a byte limit, page-count limit and extracted-character limit before returning results.
- Disables PDF.js JavaScript evaluation support.
- Pages with no selectable text are marked `no_text_layer`; the overall result becomes `partial` and includes a review flag. This does not prove the page is scanned or blank.
- OCR is not implemented. Table reconstruction is not implemented; positioned text spans are preserved as evidence for a future table-aware review step.
- Malformed input produces a stable extraction error. The source bytes are not changed.

## Runtime capacity and routing

PDF parsing is CPU-intensive. Cloudflare currently documents 10 ms CPU per request on Workers Free, compared with a 30-second default on Workers Paid (configurable up to five minutes). The parser is therefore kept out of request handlers and public routes. A future administrator workflow must choose a browser/isolated processing runtime or a suitably provisioned job worker, with authentication, rate limits, page/size limits and retries. Do not assume a successful local unit test proves a real document will fit the Free CPU budget.

## Publication boundary

Fetching, hashing and extraction are not approval. New curriculum entries must remain unpublished until an authorized human reviewer validates their content and page references, and the existing curriculum publication gate succeeds. No OCR, table reconstruction, curriculum structuring, review UI, admin authentication or publication route is implemented yet.
