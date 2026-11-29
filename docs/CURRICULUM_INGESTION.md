# Curriculum document ingestion — safety contract

## Current implementation

The code is split into pure validation and a server-only fetch primitive:

- `src/domain/curriculum-ingestion.ts` validates candidate metadata and completed retrieval metadata.
- `worker/curriculum-fetch.ts` downloads an official document with a bounded, redirect-aware fetch flow. It is not connected to a public route and must only be called from a future authenticated, rate-limited curriculum-admin workflow.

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

The fetch primitive is tested with mocked responses for normal downloads, official cross-host redirects, off-domain redirect blocking, URL-credential blocking, size enforcement, fake-PDF rejection, redirect limits and HTTP errors.

## Publication boundary

Fetching, hashing and extraction are not approval. New curriculum entries must remain unpublished until an authorized human reviewer validates their content and page references, and the existing curriculum publication gate succeeds. PDF page extraction, OCR and review UI are not implemented yet.
