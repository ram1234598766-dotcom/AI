# Project Status

**Updated:** 2026-11-29  
**Repository source:** React foundation + curriculum provenance, comparison, bounded retrieval and page-preserving PDF text extraction  
**Latest source commit:** `5e1a7d1003759ff2ae9170f90670ff2dbc958667`  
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
- The React source changes described below have not been deployed to this preview; 0.1.0 remains live.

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
- PDF text-layer extraction using `unpdf`/serverless PDF.js, with one-based page references, positioned text spans, configurable byte/page/character limits and explicit partial-extraction review flags.
- Empty/image-only or otherwise textless pages are retained as `no_text_layer`; no OCR or table reconstruction is claimed.
- Unit tests for profile validation, task logic, curriculum provenance, version comparison, ingestion metadata, downloader behavior and PDF extraction.
- Playwright smoke tests for note persistence and AI-not-ready labels.
- GitHub Actions workflow for typecheck, unit tests, production build and Chromium browser tests.

## Verification status

- Latest passing CI run: https://github.com/ram1234598766-dotcom/AI/actions/runs/46285195657
- Verified commit: `5e1a7d1003759ff2ae9170f90670ff2dbc958667`.
- Passed: dependency installation, TypeScript typecheck, **37 Vitest unit tests across 7 files**, Vite production build, Playwright Chromium installation and **2 browser end-to-end tests**.
- PDF extraction is an isolated server-side helper only. It is not called by a public route or admin interface.
- The React source has not been deployed to the live Worker; 0.1.0 remains live.
- No official syllabus documents or curriculum chapter records have been imported or published. The current curriculum code is infrastructure only.

## Important extraction/runtime limitations

- Extraction covers the selectable PDF text layer. It does not perform OCR or reconstruct tables.
- Pages without text are flagged for human review; this does not automatically classify them as scanned.
- Cloudflare's Free Workers tier has a 10 ms CPU limit per request. Do not invoke PDF parsing from a public Worker request; select browser/isolated processing or a suitably provisioned job runtime.
- Extraction is not verification or approval. No extracted curriculum is published automatically.

## Next priorities

1. Build an authenticated curriculum administration workflow for candidate submission, scheduling, extraction review, approval/rejection, audit history and safe publication. Do not expose document downloads publicly.
2. Add a reviewable curriculum version diff, reviewer notes and rollback before any extracted content is published.
3. Verify the built React static assets and `/api/health` in a non-production Cloudflare preview; keep the current preview unchanged until that succeeds.
4. Build a verified local-model catalogue with source/licence/size metadata, download consent and actual local inference.
5. Add OCR and table-aware extraction through a separate bounded processing path, with provenance and review states.
