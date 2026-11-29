# Changelog

## 0.2.9 — Protected curriculum admin API handler (2026-11-29)

- Added an internal handler for review queue listing, record detail and review actions.
- Authenticates every request with the verified Cloudflare Access identity and D1 role allowlist.
- Derives audit actor and role on the server; strict request schemas reject client-provided actor fields.
- Adds bounded JSON request bodies, same-origin write checks, no-store/security response headers and controlled 401/403/409/413/415 errors.
- Added local Workers/D1 integration coverage for queue reads, validation writes, reviewer approval denial, extra actor field rejection, cross-origin write blocking and oversized body rejection.
- The handler is not mounted in the deployed Worker. No Access app/policy, remote D1 database, rate-limit configuration or admin UI is configured.

## 0.2.8 — Cloudflare Access identity and admin role allowlist (2026-11-29)

- Added verification of Cloudflare Access signed assertions from the Cf-Access-Jwt-Assertion header.
- Added RSA RS256/JWK signature verification, issuer/audience and time-claim checks, and fail-closed error handling.
- Added a D1 account allowlist for active reviewer/administrator roles. Access login alone does not grant an application role.
- Added migration 0002 for explicitly provisioned admin identities and uniqueness/role constraints.
- Added signed-JWT unit tests, local D1 role-lookup integration tests and SQLite migration checks for role constraints.
- No Access application/policy, remote D1 database or admin UI is configured.

## 0.2.7 — D1 review repository read/write operations (2026-11-29)

- Added transactional D1 record creation and state-transition persistence, with optimistic status/timestamp checks.
- Added a database trigger that checks each audit event against the current document state and the preceding event.
- Added single-record loading with ordered audit history and bounded paginated review-queue reads by status.

## 0.2.6 — Curriculum review state machine and D1 schema (2026-11-29)

- Added the MVP's detected/retrieved/extracted/validation/approval/publication lifecycle, plus extraction failure, rejection, reprocessing and archive paths.
- Added role-gated domain commands, state prerequisites, extraction completeness checks and append-only audit event records.
- Added numbered D1 migrations for review documents and events, with constraints, indexes, foreign keys and audit/state triggers.

## 0.2.5 — Page-preserving PDF text extraction (2026-11-29)

- Added the MIT-licensed unpdf serverless PDF.js adapter for curriculum PDFs.
- Extracts the selectable text layer with one-based page references and positioned text spans; pages without selectable text are flagged for review.
- Enforces byte, page-count and extracted-character limits; OCR and table reconstruction are not implemented.

## 0.2.4 — Bounded curriculum downloader (2026-11-29)

- Added a bounded official-document fetcher with manually validated redirects, MIME/signature checks and SHA-256.

## 0.2.3 — Curriculum ingestion guards (2026-11-29)

- Added official URL, response metadata, MIME, size and digest validation.

## 0.2.2 — Curriculum comparison (2026-11-29)

- Added year-to-year chapter comparison by stable IDs.

## 0.2.1 — CI and curriculum provenance (2026-11-29)

- Added GitHub Actions quality gates and source/page provenance checks.

## 0.2.0 — React foundation (2026-11-29)

- Added React + TypeScript + Vite app structure, dashboard, local data and test foundations.

## 0.1.0-preview — 2026-11-29

- Created the separate Cloudflare Workers preview with app shell and health endpoint.
