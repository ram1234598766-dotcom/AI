# Changelog

## 0.2.8 — Cloudflare Access identity and admin role allowlist (2026-11-29)

- Added verification of Cloudflare Access signed assertions from the Cf-Access-Jwt-Assertion header.
- Added RSA RS256/JWK signature verification, issuer/audience and time-claim checks, and fail-closed error handling.
- Added a D1 account allowlist for active reviewer/administrator roles. Access login alone does not grant an application role.
- Added migration 0002 for explicitly provisioned admin identities and uniqueness/role constraints.
- Added signed-JWT unit tests, local D1 role-lookup integration tests and SQLite migration checks for role constraints.
- No Access application/policy, remote D1 database, public admin API or admin UI is configured.

## 0.2.7 — D1 review repository read/write operations (2026-11-29)

- Added transactional D1 record creation and state-transition persistence, with optimistic status/timestamp checks.
- Added a database trigger that checks each audit event against the current document state and the preceding event.
- Added single-record loading with ordered audit history and bounded paginated review-queue reads by status.
- Added tests for persistence, stale-write handling, source immutability, event history reconstruction, invalid stored data and queue filters.
- D1 remains unprovisioned/unbound and no public API or admin UI is exposed.

## 0.2.6 — Curriculum review state machine and D1 schema (2026-11-29)

- Added the MVP's detected/retrieved/extracted/validation/approval/publication lifecycle, plus extraction failure, rejection, reprocessing and archive paths.
- Added role-gated domain commands, state prerequisites, extraction completeness checks and append-only audit event records.
- Added a numbered D1 migration for review documents and audit events, with constraints, indexes, foreign keys and audit update/delete/state-sequence guards.
- Added unit tests for the review state machine and Python/SQLite migration smoke tests.
- Actor roles must come from a trusted future authentication layer; no admin endpoint is exposed.

## 0.2.5 — Page-preserving PDF text extraction (2026-11-29)

- Added the MIT-licensed unpdf serverless PDF.js adapter for curriculum PDFs.
- Extracts the selectable text layer while preserving one-based PDF page references and positioned text spans.
- Marks pages with no selectable text and returns an explicit partial-extraction review flag instead of dropping those pages.
- Enforces byte, page-count and extracted-character limits; rejects invalid signatures and malformed PDFs.
- OCR and table reconstruction remain unimplemented.

## 0.2.4 — Bounded curriculum downloader (2026-11-29)

- Added a server-side official-document fetcher with manual redirect handling and destination validation on every hop.
- Added a timeout, bounded redirect count, streaming byte limit, strict PDF/plain-text MIME checks, PDF signature validation and UTF-8 validation.
- Added exact-byte SHA-256 metadata.

## 0.2.3 — Curriculum ingestion guards (2026-11-29)

- Added candidate document validation against approved official HTTPS CBSE/NCERT hosts.
- Added post-retrieval metadata checks for redirect destination, HTTP status, PDF/plain-text MIME type, actual and declared byte length and configurable size cap.
- Added deterministic SHA-256 hashing of retrieved bytes using Web Crypto.

## 0.2.2 — Curriculum comparison (2026-11-29)

- Added a pure year-to-year chapter comparison helper using stable chapter IDs.
- Added added/removed/modified results without mutating source snapshots.

## 0.2.1 — CI and curriculum provenance (2026-11-29)

- Added GitHub Actions quality gates for typecheck, unit tests, production build and Chromium browser smoke tests.
- Added official-source URL validation and source/page provenance gates for curriculum chapter publication.

## 0.2.0 — React foundation (2026-11-29)

- Added React + TypeScript + Vite application structure.
- Added Cloudflare Vite plugin and Worker API/static-assets entry.
- Added dashboard, curriculum profile, notes, planner, AI readiness and privacy screens.

## 0.1.0-preview — 2026-11-29

- Created a Cloudflare Workers preview with app UI and health endpoint.
- Added local curriculum preferences, notes, planner, export and clear controls.
- Added browser capability reporting while marking model installation/inference unavailable.
