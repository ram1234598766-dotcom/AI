# Curriculum document ingestion — safety contract

## Scope of the current implementation

`src/domain/curriculum-ingestion.ts` currently provides validation primitives only. It does not make HTTP requests, download files, parse PDFs, create curriculum rows, or publish content.

## Candidate allowlist

A candidate URL must use HTTPS and resolve to one of the approved CBSE/NCERT hosts (or a subdomain): `cbseacademic.nic.in`, `cbse.gov.in`, or `ncert.nic.in`. This is an initial policy tied to the MVP's official-source catalogue.

## Retrieval requirements for a future fetcher

- Disable automatic redirect following.
- Resolve each redirect `Location` against the current URL, then validate the destination before issuing another request.
- Reject non-HTTPS, non-allowlisted hosts, credentials in URLs, unsupported ports, private IP literals and more than a small bounded number of redirects.
- Enforce request timeouts and maximum response bytes while streaming. Do not rely only on a remote `Content-Length` header.
- Accept only PDF and plain-text MIME types initially. Validate file signatures (for PDF, the expected magic header) rather than trusting headers alone.
- Generate an internal object ID. Do not use a remote filename as a path.
- Store the source URL, final URL, status, MIME type, retrieval time, byte length, content hash and extraction state.
- Do not execute or render remote HTML or embedded active content as part of document ingestion.
- Failed retrieval or partial extraction must be visible and retryable. Do not silently drop pages, tables or source locations.

## Current pure validation API

- `curriculumIngestionCandidateSchema` validates the user/admin candidate metadata.
- `validateRetrievedDocument` validates a completed response's requested/final URL, status, MIME type and declared/actual byte counts against a configurable maximum (25 MiB default).
- `sha256Hex` hashes the exact downloaded bytes using Web Crypto.

## Publication boundary

Ingestion, extraction and hashing are not approval. New curriculum entries remain unpublished until an authorized human reviewer validates their content and page references, and the existing curriculum publication gate succeeds.
