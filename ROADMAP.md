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

## Current position

### 0.1.0 — deployed and browser-verified

- Cloudflare Worker shell and health endpoint.
- Local profile, notes, planner and local data export/clear controls.
- Truthful AI-not-ready state and official-source links.

### 0.2.0 — source scaffolded, build checks pending

- React + TypeScript + Vite.
- Cloudflare Vite plugin and Worker API entry.
- Zod profile validation, task helpers, local storage and device capability service.
- Vitest and Playwright scaffolding.

### Immediate next steps

1. Complete dependency installation in a network-enabled environment and create a lockfile.
2. Generate Worker binding types, then typecheck and run unit tests.
3. Run production build and Playwright; fix failures.
4. Verify React static asset routing and `/api/health` in a test deployment.
5. Only then replace the live prototype.
6. Begin official CBSE/NCERT document retrieval and review pipeline.

