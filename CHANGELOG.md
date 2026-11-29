# Changelog

## 0.2.7 — D1 review repository read/write operations (2026-11-29)

- Added transactional D1 record creation and state-transition persistence, with optimistic status/timestamp checks.
- Added a database trigger that checks each audit event against the current document state and the preceding event.
- Added single-record loading with ordered audit history and bounded paginated review-queue reads by status.
- Added tests for persistence, stale-write handling, source immutability, event history reconstruction, invalid stored data and queue filters.
- CI passed 62 unit tests, 8 SQLite migration checks, typecheck, build and 2 browser tests.
- D1 remains unprovisioned/unbound and no public API or admin UI is exposed.

## 0.2.6 — Curriculum review state machine and D1 schema (2026-11-29)

- Added the MVP's detected/retrieved/extracted/validation/approval/publication lifecycle, plus extraction failure, rejection, reprocessing and archive paths.
- Added role-gated domain commands, state prerequisites, extraction completeness checks and append-only audit event records.
- Added a numbered D1 migration for review documents and audit events, with constraints, indexes, foreign keys and audit update/delete/state-sequence guards.
- Added unit tests for the review state machine and Python/SQLite migration smoke tests.
- The D1 database is not provisioned or bound, no admin endpoint is exposed and actor roles must come from a trusted future authentication layer.

## 0.2.5 — Page-preserving PDF text extraction (2026-11-29)

- Added the MIT-licensed `unpdf` serverless PDF.js adapter for curriculum PDFs.
- Extracts the selectable text layer while preserving one-based PDF page references and positioned text spans.
- Marks pages with no selectable text and returns an explicit partial-extraction review flag instead of dropping those pages.
- Enforces byte, page-count and extracted-character limits; rejects invalid signatures and malformed PDFs.
- Kept extraction out of public Worker routes and approval/publication workflows. OCR and table reconstruction remain unimplemented.

## 0.2.4 — Bounded curriculum downloader (2026-11-29)

- Added a server-side official-document fetcher with manual redirect handling and destination validation on every hop.
- Added a timeout, bounded redirect count, streaming byte limit, strict PDF/plain-text MIME checks, PDF signature validation and UTF-8 validation.
- Added exact-byte SHA-256 metadata.
- Added mocked-fetch tests for official redirects, off-domain redirect blocking, embedded credentials, size limits, invalid PDF signatures and non-success responses.
- Kept the downloader out of public routes pending an authenticated and rate-limited curriculum-admin workflow.

## 0.2.3 — Curriculum ingestion guards (2026-11-29)

- Added candidate document validation against approved official HTTPS CBSE/NCERT hosts.
- Added post-retrieval metadata checks for redirect destination, HTTP status, PDF/plain-text MIME type, actual and declared byte length and configurable size cap.
- Added deterministic SHA-256 hashing of retrieved bytes using Web Crypto.
- Added unit tests for untrusted hosts, redirects, unsupported content types, status failures, size limits and hash correctness.

## 0.2.2 — Curriculum comparison (2026-11-29)

- Added a pure year-to-year chapter comparison helper using stable chapter IDs.
- Added added/removed/modified results without mutating source snapshots.
- Added duplicate-ID validation to avoid silently overwriting chapters.

## 0.2.1 — CI and curriculum provenance (2026-11-29)

- Added GitHub Actions quality gates for typecheck, unit tests, production build and Chromium browser smoke tests.
- Added official-source URL validation and source/page provenance gates for curriculum chapter publication.
- Added tests preventing publication from unapproved, unverified or page-mismatched records.

## 0.2.0 — React foundation (2026-11-29)

- Added React + TypeScript + Vite application structure.
- Added Cloudflare Vite plugin and Worker API/static-assets entry.
- Separated curriculum-profile validation, task logic, local storage and device capability detection.
- Added dashboard, curriculum profile, notes, planner, AI readiness and privacy screens.

## 0.1.0-preview — 2026-11-29

- Created a Cloudflare Workers preview with app UI and health endpoint.
- Added local curriculum preferences, notes, planner, export and clear controls.
- Added browser capability reporting while marking model installation/inference unavailable.
- Linked official CBSE and NCERT portals without inventing syllabus data.
- Verified app and health endpoints in a browser and exercised local interactions.
