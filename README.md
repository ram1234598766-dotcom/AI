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
- D1 schema migrations for review documents, audit events and explicitly provisioned administrator accounts, with constraints, indexes, foreign keys and audit/state triggers.
- D1 repository adapter for atomic record creation, transactional state transitions, optimistic concurrency, individual record loading and paginated status-filtered review queues.
- Local Cloudflare Workers/D1 integration tests that apply the migrations and exercise the actual D1 adapter.
- Cloudflare Access JWT verification using the signed request assertion, RS256/JWK signature validation, issuer/audience/time checks and an operator-provisioned D1 role allowlist.
- An internal, unmounted curriculum admin API handler for review queue, record detail and validated review actions; request bodies are bounded/strict, writes are same-origin only, and actor identity is server-derived.
- Browser-local notes and study planner, local data export/clear, and honest browser AI-readiness reporting.
- Vitest unit tests, Workers/D1 integration tests, Python/SQLite migration checks and Playwright browser smoke tests.

## Local development

Requirements: Node.js 22.12+, npm 10+ and Python 3.10+.

~~~
npm install
npm run dev
python3 scripts/test-d1-migrations.py
npm test
npm run test:workers
~~~

## Checks

~~~
npm run typecheck
npm test
npm run test:workers
python3 scripts/test-d1-migrations.py
npm run build
npm run test:e2e
~~~

GitHub Actions run 46289749487 passed on November 29, 2026. It passed TypeScript typecheck, 68 unit tests across 10 files, 14 Workers/D1 integration tests across 3 files, 9 SQLite migration checks, the production build and 2 Chromium browser tests.

## Cloudflare

The app uses the Cloudflare Vite plugin, Worker Static Assets and Wrangler configuration. Keep secrets out of source control.

The D1 schema is versioned under migrations/. The test runtime uses a local-only D1 database; no remote D1 database is provisioned or bound to the deployed Worker.

The Access authentication module requires the exact team issuer and app audience configuration, plus a D1 account record explicitly provisioned for the verified subject. No Access application/policy or admin endpoint is configured yet.

## Not yet implemented or deployed

- The live 0.1.0 preview remains separate from the React source.
- No remote D1 database/binding, Access application/policy, ADMIN_ACCESS_ISSUER or ADMIN_ACCESS_AUD setting is configured.
- The curriculum admin API handler is not mounted in worker/index.ts, so its routes are not publicly reachable.
- There is no administrator UI or self-service account provisioning. The initial admin must be provisioned by an operator after a dedicated D1 database is configured.
- Deployed rate limits and real Access-policy/CSRF verification remain to be configured before mounting admin routes.
- PDF OCR and table reconstruction, curriculum version rollback and impact notifications are incomplete.
- No official syllabus documents or chapters have been imported or published.
- Local model downloads/inference, AI tutor, quizzes, flashcards, image intelligence, cloud sync and PWA support are not complete.

PDF parsing is CPU-intensive and is not exposed through a public Worker route. A future admin workflow must use an isolated processing environment or appropriately provisioned job worker.

See ROADMAP.md, PROJECT_STATUS.md, docs/ADMIN_AUTH.md, docs/CURRICULUM_VERIFICATION.md, docs/ARCHITECTURE.md and CHANGELOG.md.
