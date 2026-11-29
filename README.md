# Smart Learning Assistant

A privacy-conscious AI learning workspace initially designed for CBSE/NCERT and the 2026–27 academic session. The engineering requirements are based on the supplied MVP specification.

## Live preview

- App: https://smart-learning-assistant.smart-learning-assistant.workers.dev/
- Health: https://smart-learning-assistant.smart-learning-assistant.workers.dev/api/health

The live address currently serves the verified 0.1.0 Cloudflare Worker prototype. The React/TypeScript code in this repository is iteration 0.2.x and has not replaced the live preview.

## Implemented in source

- React + TypeScript + Vite interface and Cloudflare Worker entry point.
- Local curriculum profile with Zod validation.
- Provenance-first curriculum document and chapter schemas, official-source hostname validation and publication checks.
- Deterministic year-to-year chapter comparison by stable IDs, with added, removed and modified records.
- Bounded server-side official-document fetcher: manual redirects, official-host checks on each hop, timeout, streamed size limit, allowed MIME types, PDF signature validation and SHA-256.
- Isolated PDF text-layer extractor with one-based page references, positioned text spans, byte/page/character limits and explicit partial-extraction flags.
- Curriculum review state machine with all MVP verification states, reviewer/administrator command roles, rejection/reprocessing/archive paths and append-only audit history.
- D1 schema migration for review documents and audit events, with source/status constraints, foreign keys, indexes and audit-event update/delete and state-sequence triggers.
- D1 repository adapter for atomic record creation, transactional state transitions, optimistic concurrency, individual record loading and paginated status-filtered review queues.
- Browser-local notes and study planner.
- Data export and selective local-data clearing.
- Honest browser capability reporting; local model installation and inference remain marked unavailable.
- Official CBSE and NCERT portal links; no syllabus chapter list is fabricated.
- Vitest unit tests, Python/SQLite migration smoke tests and Playwright browser smoke tests.

## Local development

Requirements: Node.js 22.12+, npm 10+ and Python 3.10+ for the SQL migration smoke test.

```bash
npm install
npm run dev
python3 scripts/test-d1-migrations.py
```

## Checks

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

GitHub Actions run 46287044233 passed on November 29, 2026. It passed TypeScript typecheck, 62 unit tests across 9 files, 8 SQLite migration checks, the production build and 2 Chromium browser tests.

## Cloudflare

The app uses the Cloudflare Vite plugin, Worker Static Assets and `wrangler.jsonc`. Run `npm run cf-typegen` after installing dependencies to generate binding types. Keep secrets in Cloudflare-managed secret storage; never commit `.dev.vars` or `.env`.

D1 setup is intentionally pending: no database is provisioned or connected yet. The versioned schema is in `migrations/`; validate it locally and configure a distinct development database before any remote migration.

## Not yet implemented

The document fetcher and PDF extractor are isolated helpers; neither is exposed as a public route. The review state machine and D1 repository are tested domain/persistence modules only. There is no login, Cloudflare Access integration, trusted role provisioning, D1 binding, deployed database, API endpoint or admin UI yet. OCR, table reconstruction, curriculum version rollback and impact notifications are not complete. The live 0.1.0 preview is still separate from the React source. Local model downloads and inference, AI tutor, quizzes, flashcards, image processing, cloud sync and PWA support are also not complete. No syllabus documents or chapter records have been imported or published.

PDF extraction on Cloudflare Workers needs a suitable CPU budget; the Free tier's 10 ms CPU/request is not suitable for real curriculum PDFs. A future admin workflow must use an isolated processing environment or appropriately provisioned job worker.

See [ROADMAP.md](ROADMAP.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), [architecture](docs/ARCHITECTURE.md), [curriculum model](docs/CURRICULUM.md), [ingestion rules](docs/CURRICULUM_INGESTION.md), [verification workflow](docs/CURRICULUM_VERIFICATION.md) and [CHANGELOG.md](CHANGELOG.md).
