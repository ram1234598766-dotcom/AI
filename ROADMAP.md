# Smart Learning Assistant — Implementation Roadmap

**Planning source:** User-provided `MVP.txt`  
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
- GitHub Actions has passed typecheck, 15 unit tests, production build and 2 Chromium end-to-end checks on the previous curriculum-comparison commit.

### Curriculum model — domain primitives implemented

- Official source catalogue contains the three portals identified in the MVP specification: CBSE Academic, CBSE and NCERT.
- Curriculum-document schema checks HTTPS and the approved host list.
- Chapter records require document/page provenance.
- Publication checks require approved chapter and document states, matching document IDs, an official source, a verified page count and an in-range page reference.
- Year-to-year comparison identifies added, removed and modified chapter snapshots using stable chapter IDs.
- Ingestion metadata guard checks the candidate and final URLs, HTTP status, PDF/plain-text content type, declared/actual size and SHA-256 hash.
- No network fetcher, PDF text extraction, review UI or syllabus data publication exists yet.

### Immediate next steps

1. Implement a bounded official-document fetcher that disables automatic redirects, validates every redirect destination and enforces streaming size limits.
2. Add PDF page extraction and source-page metadata, marking incomplete extraction rather than silently losing tables or sections.
3. Add human review, approval, version history and rollback. Automated extraction alone must not publish data.
4. Verify built React asset routing and `/api/health` in a non-production preview; keep the current preview unchanged until that succeeds.
5. Implement a verified local-model catalogue and real inference lifecycle.
