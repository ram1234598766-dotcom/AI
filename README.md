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
- Browser-local notes and study planner.
- Data export and selective local-data clearing.
- Honest browser capability reporting; local model installation and inference remain marked unavailable.
- Official CBSE and NCERT portal links; no syllabus chapter list is fabricated.
- Vitest unit tests and Playwright browser smoke tests.

## Local development

Requirements: Node.js 22.12+ and npm 10+.

```bash
npm install
npm run dev
```

## Checks

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

GitHub Actions run 46282572561 completed successfully on November 29, 2026. It passed dependency installation, TypeScript typecheck, unit tests, production build and Chromium end-to-end tests for the provenance module. The new year-to-year comparison module is included in the subsequent commit and is awaiting its own run.

## Cloudflare

The app uses the Cloudflare Vite plugin, Worker Static Assets and `wrangler.jsonc`. Run `npm run cf-typegen` after installing dependencies to generate binding types. Keep secrets in Cloudflare-managed secret storage; never commit `.dev.vars` or `.env`.

## Not yet implemented

Official curriculum document ingestion and human approval, local model downloads and actual inference, AI tutor, quizzes, flashcards, document/image processing, cloud sync, PWA and administration are not complete. The curriculum source model and comparison logic are infrastructure only; no syllabus documents or chapter data have been imported or published.

See [ROADMAP.md](ROADMAP.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), [architecture](docs/ARCHITECTURE.md), [curriculum model](docs/CURRICULUM.md) and [CHANGELOG.md](CHANGELOG.md).
