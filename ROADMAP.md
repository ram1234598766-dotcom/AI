# Smart Learning Assistant — Implementation Roadmap

**Planning source:** User-provided MVP.txt  
**Initial curriculum:** CBSE / NCERT, academic session 2026–27  
**Hosting direction:** Cloudflare Workers

## Non-negotiable product constraints

- Official curriculum statements require traceable source documents and provenance. Never invent chapters, topics, deletions or exam changes.
- A model is ready only after compatibility checks, explicit download consent, initialization and successful test inference.
- Student notes and learning data stay local by default; cloud sync remains optional and permissioned.
- Ship verified features rather than decorative placeholders.
- Report tests, commits, pushes and deployments only after evidence.

## Phased delivery plan

| Phase | MVP milestones | Scope | Exit criteria |
|---|---:|---|---|
| 0. Discovery | 1 | Inspect repository, environment, deployment and Cloudflare resources. | Existing work and constraints are understood before changes. |
| 1. Foundation | 2–4 | TypeScript, validation, design system, test setup, landing/dashboard, navigation and settings. | Typecheck, tests, production build and responsive smoke checks pass. |
| 2. Curriculum intelligence | 5–8 | Boards, sessions, grade/subject structure, official sources, ingestion, verification, approval, versioning and annual updates. | Published records retain official source, retrieval metadata, page reference, reviewer and version. |
| 3. Study content | 9 | Subject/chapter/topic pages, study guides and resource library. | Guides align with approved curriculum and identify coverage gaps. |
| 4. Local AI | 10–11 | Device checks, licensed model registry, consent, downloads/cache, execution lifecycle and fallbacks. | Real compatible model download and test inference succeed on a supported device. |
| 5. AI orchestration and tutor | 12–13 | Classification, curriculum retrieval, typed tools, permissions, model routing, chat and streaming. | Tutor uses selected curriculum context and validated tools, with sources/capability disclosure. |
| 6. Learning tools | 14 | Notes, flashcards, quizzes, scoring, planner and progress analytics. | Persistence, scoring and progress are tested against real user activity. |
| 7. Multimodal/research | 15–16 | Document extraction, image/OCR, optional audio, public research and citation/security protections. | Supported files process safely; source links and recovery paths are present. |
| 8. Offline/admin | 17 and 27 | PWA, offline learning, local cache, curriculum admin, review queues, notifications and rollback. | Offline status is truthful; admin actions are authorized and auditable. |
| 9. Hardening/delivery | 18–20 | Security, privacy, accessibility, performance, browser matrix, tests and deployment. | Acceptance gates pass and deployment is independently verified. |

## Current execution state

### Foundation — implemented and CI-verified

- React + TypeScript + Vite and Cloudflare Worker entry.
- Responsive dashboard, curriculum profile, notes, planner, AI-readiness and privacy screens.
- Local-first persistence and export/clear controls.
- Latest CI run 46289749487 passed typecheck, 68 unit tests, 14 Workers/D1 integration tests, 9 SQLite migration checks, production build and 2 Chromium end-to-end tests: https://github.com/ram1234598766-dotcom/AI/actions/runs/46289749487

### Curriculum model, extraction, review and admin backend — tested modules, not deployed

- Official source catalogue contains CBSE Academic, CBSE and NCERT, as specified in the MVP.
- Curriculum document/chapter schemas retain source/page provenance; publication is gated by approval and page validity.
- Year-to-year comparison identifies added, removed and modified chapter snapshots using stable chapter IDs.
- Server-side fetcher follows redirects manually, checks every destination, bounds the download, verifies content type and PDF signature, and hashes exact bytes.
- PDF text-layer extraction preserves every source page and positioned text spans. Pages without selectable text stay in the result with explicit review flags; OCR and table reconstruction remain unimplemented.
- Review state machine implements the MVP verification lifecycle, role-aware commands, completeness gates, rejection, reprocessing, archival and append-only audit events.
- D1 migrations define review documents, audit events and role-provisioned curriculum administrators.
- D1 repository supports transactional creation/transitions, optimistic concurrency, single-record reads and paginated status-filtered queue reads.
- Workers Vitest integration tests apply all migrations to a local D1 simulator and exercise full lifecycle, stale-write prevention, audit triggers, role lookup and protected admin API behavior.
- Cloudflare Access JWT verification checks signed assertions, RSA/JWK signatures, issuer/audience/time claims. A valid Access session has no role until an operator provisions a corresponding active D1 account.
- Internal admin API handler supports queue reads, record details and review actions; every request authenticates, POST writes require same-origin and client-supplied actor fields are rejected.
- No remote D1 database, Access application/policy, mounted admin API or admin UI exists. The live 0.1.0 preview remains separate. No official syllabus documents or chapters have been imported or published.

### Immediate next steps

1. Provision a dedicated non-production D1 database and apply migrations only after confirming the resource identity.
2. Configure a Cloudflare Access application and policy and test real Access-issued tokens against the configured issuer/audience.
3. Add deployed rate limits and production request-origin protections, then mount the tested API in a non-production Worker.
4. Build the admin review UI and operator-only account provisioning; add version-diff review, rollback and change impact analysis.
5. Verify React static assets and /api/health on a non-production Cloudflare preview; keep the existing 0.1.0 preview unchanged until then.
6. Implement a verified local-model catalogue and actual inference lifecycle.
