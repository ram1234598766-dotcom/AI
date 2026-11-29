# Changelog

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
- Fixed TypeScript Web Crypto buffer typing discovered by CI.

## 0.2.2 — Curriculum comparison (2026-11-29)

- Added a pure year-to-year chapter comparison helper using stable chapter IDs.
- Added added/removed/modified results without mutating source snapshots.
- Added duplicate-ID validation to avoid silently overwriting chapters.
- Added unit tests for equality, modifications, additions, removals and immutability.

## 0.2.1 — CI and curriculum provenance (2026-11-29)

- Added GitHub Actions quality gates for typecheck, unit tests, production build and Chromium browser smoke tests.
- Corrected an unused import found by the first CI run.
- Added official-source URL validation and source/page provenance gates for curriculum chapter publication.
- Added tests preventing publication from unapproved, unverified or page-mismatched records.

## 0.2.0 — React foundation (2026-11-29)

- Added React + TypeScript + Vite application structure.
- Added Cloudflare Vite plugin and Worker API/static-assets entry.
- Separated curriculum-profile validation, task logic, local storage and device capability detection.
- Added dashboard, curriculum profile, notes, planner, AI readiness and privacy screens.
- Added Vitest unit tests and Playwright smoke-test scaffolding.

## 0.1.0-preview — 2026-11-29

- Created a Cloudflare Workers preview with app UI and health endpoint.
- Added local curriculum preferences, notes, planner, export and clear controls.
- Added browser capability reporting while marking model installation/inference unavailable.
- Linked official CBSE and NCERT portals without inventing syllabus data.
- Verified app and health endpoints in a browser and exercised local interactions.
