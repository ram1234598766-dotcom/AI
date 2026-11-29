# Project Status

**Updated:** 2026-11-29  
**Repository source:** React foundation + curriculum provenance, comparison and bounded-fetch primitives  
**Live preview:** 0.1.0 Cloudflare Worker (separate from this repository source)

## Repository and access discovery

- Target: `ram1234598766-dotcom/AI`; repository was initially empty and push permission was confirmed.
- Source tree and roadmap are committed to the `main` branch.
- Cloudflare Workers.dev namespace and `smart-learning-assistant` Worker were created.
- R2 was not enabled; no R2 dependency is used.
- D1 and custom domains were empty during initial discovery.

## Live 0.1.0 preview

- App: https://smart-learning-assistant.smart-learning-assistant.workers.dev/
- Health: https://smart-learning-assistant.smart-learning-assistant.workers.dev/api/health
- The deployment record assigned 100% traffic to the uploaded Worker version.
- Browser checks returned HTTP 200 for both routes.
- Interaction checks passed for profile save, note creation, task completion, AI-not-ready messaging and temporary-data cleanup.

## Implemented in repository source

- React + TypeScript + Vite app shell and responsive screens.
- Cloudflare Vite plugin configuration and Worker API/static-assets entry point.
- Zod curriculum-profile validation and typed task helpers.
- Browser-local profile, notes and planner persistence.
- Local-data export and clear operations.
- Browser capability reporting without falsely declaring model readiness.
- Curriculum document/chapter schemas with official-source URL validation, provenance and publication-gate checks.
- Year-to-year chapter comparison by stable IDs, with added, removed and modified chapter sets.
- Bounded server-side curriculum downloader with manual redirects, destination allowlist checks, timeout, streamed size limit, PDF/plain-text content checks and SHA-256.
- Unit tests for profile validation, task logic, curriculum provenance, version comparison, ingestion metadata and server-side downloader behavior.
- Playwright smoke tests for note persistence and AI-not-ready labels.
- GitHub Actions workflow for typecheck, unit tests, production build and Chromium browser tests.

## Verification status

- Latest passing CI run: https://github.com/ram1234598766-dotcom/AI/actions/runs/46283725772
- Passed on the current fetcher commit: dependency installation, TypeScript typecheck, 30 Vitest unit tests across 6 files, Vite production build, Playwright Chromium install and 2 end-to-end tests.
- The fetcher is a server-side module only; it is not wired to any public route or admin interface.
- The React source has not been deployed to the live Worker; 0.1.0 remains live.
- No official syllabus documents or curriculum chapter records have been imported or published. The current curriculum code is infrastructure only.

## Next priorities

1. Add PDF page extraction with page provenance, explicit incomplete/error states and no automatic publication.
2. Add an authenticated administrator workflow for candidate submission, fetch scheduling, extraction review, approval and audit history. Do not expose document downloads publicly.
3. Add a reviewable curriculum version diff and rollback process before any extracted content is published.
4. Verify built React asset routing and `/api/health` in a non-production preview; keep the current preview unchanged until that succeeds.
5. Build a verified local-model catalogue with source/licence/size metadata, download consent and actual local inference.
