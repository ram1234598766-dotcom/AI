# Project Status

**Updated:** 2026-11-29  
**Latest code commit:** `bd623f768cc677d8c3c6ba25e9b59acd7a9cfff9`  
**Latest passing CI:** https://github.com/ram1234598766-dotcom/AI/actions/runs/46287044233  
**Live preview:** 0.1.0 Cloudflare Worker (separate from the React repository source)

## Implemented in repository source

- React + TypeScript + Vite dashboard, curriculum profile, notes, planner and local-first data controls.
- Browser capability reporting without falsely marking an AI model as installed or inference-ready.
- Official CBSE/NCERT source validation, curriculum document/chapter provenance and publication checks.
- Year-to-year curriculum snapshot comparison by stable IDs.
- Bounded official-document fetcher with manually validated redirects, streaming size cap, MIME/PDF signature checks and SHA-256.
- Isolated PDF text-layer extractor with per-page references and positioned spans. Textless pages remain as review flags; OCR/table reconstruction are not implemented.
- Curriculum review state machine with MVP verification states, reviewer/administrator command roles, rejection, reprocessing, archival, completeness gates and append-only audit events.
- D1 migration with review-document and audit-event tables, status/provenance constraints, foreign keys, indexes, append-only triggers and state-sequence validation.
- D1 repository adapter: transactional creation and transitions, optimistic concurrency, single-record loading and bounded paginated status-filtered review queue.
- CI: TypeScript, Vitest, local SQLite migration smoke tests, Vite production build and Playwright browser tests.

## Latest verification

- Passing workflow: https://github.com/ram1234598766-dotcom/AI/actions/runs/46287044233
- Verified commit: `bd623f768cc677d8c3c6ba25e9b59acd7a9cfff9`.
- Passed: TypeScript typecheck, **62 unit tests across 9 files**, **8 SQLite migration smoke tests**, production build and **2 Playwright browser tests**.
- D1 operations currently use a mocked adapter in unit tests and the migration runs against local SQLite; no real D1 integration test has run.
- No official curriculum document has been imported or published.

## Live preview and deployment distinction

- App: https://smart-learning-assistant.smart-learning-assistant.workers.dev/
- Health: https://smart-learning-assistant.smart-learning-assistant.workers.dev/api/health
- Both routes were previously browser-checked with HTTP 200.
- Live preview remains the 0.1.0 Worker. The newer React source has not been deployed.
- No D1 database or D1 binding is configured. No admin API route is exposed.

## Security and operational boundaries

- Review roles are accepted by a pure domain layer only. The caller must supply actor identity from a trusted server-side auth provider; browser-supplied role fields must never be trusted.
- The D1 repository is an internal module, not an API. Do not expose curriculum admin routes until authentication, authorization, persistent transactional writes, rate limits and audit protections are implemented.
- The schema migration has been smoke-tested with SQLite foreign keys enabled, but has not been applied to Cloudflare D1.
- PDF parsing is CPU-intensive and is not exposed through a public Worker route. Cloudflare's Free Worker request CPU budget is not suitable for real curriculum PDF extraction.
- No curriculum content is automatically approved or published.

## Next priorities

1. Provision a dedicated development D1 database, configure a non-production binding and apply the migration after confirming the database identity.
2. Add a real D1 integration test for create → retrieve → extract → validate → approve → publish and stale-write rollback.
3. Add trusted server-side identity/authorization, then admin API endpoints and review UI.
4. Add version diff, rollback and curriculum change impact analysis.
5. Verify the newer React source in a non-production Cloudflare preview while leaving the current 0.1.0 preview unchanged.
6. Continue with local model catalogue and actual inference.
