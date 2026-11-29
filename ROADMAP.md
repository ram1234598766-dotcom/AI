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
- GitHub Actions passed typecheck, 37 unit tests across 7 files, production build and 2 Chromium end-to-end checks on November 29, 2026.
- Latest passing run: https://github.com/ram1234598766-dotcom/AI/actions/runs/46285195657

### Curriculum model and ingestion — primitives implemented

- Official source catalogue contains the three portals identified in the MVP specification: CBSE Academic, CBSE and NCERT.
- Curriculum-document schema checks HTTPS and the approved host list.
- Chapter records require document/page provenance; publication is gated by approval and page validity.
- Year-to-year comparison identifies added, removed and modified chapter snapshots using stable chapter IDs.
- Server-side fetch primitive follows redirects manually, checks each destination, limits redirect count, uses a timeout, streams with a byte cap and verifies content type and PDF signature before hashing.
- PDF text-layer extraction preserves each source page number and positioned text spans. Blank/no-text pages remain in the output and cause a partial/review-required result.
- The fetcher and extractor are not exposed through public routes. No admin authentication, review UI, approval or publication flow is implemented.
- OCR and table reconstruction are not implemented. No official curriculum documents or chapters have been imported or published.

### Immediate next steps

1. Build authenticated curriculum administration: submit candidate → fetch → extract → review → approve/reject → publish, with reviewer identity and audit records.
2. Add an explicit version-diff review, rollback and change impact process before publishing extracted material.
3. Verify React static-asset routing and `/api/health` in a non-production preview; keep the current 0.1.0 preview unchanged until that succeeds.
4. Implement a verified local-model catalogue and actual inference lifecycle.
5. Add OCR and structured table extraction via a bounded processing runtime that fits the Cloudflare CPU budget.
