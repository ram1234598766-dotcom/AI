# Smart Learning Assistant

A privacy-conscious AI learning workspace initially designed for CBSE/NCERT and the 2026–27 academic session. The engineering requirements are based on the supplied MVP specification.

## Live preview

- App: https://smart-learning-assistant.smart-learning-assistant.workers.dev/
- Health: https://smart-learning-assistant.smart-learning-assistant.workers.dev/api/health

The live address currently serves the verified 0.1.0 Cloudflare Worker prototype. The React/TypeScript code in this repository is iteration 0.2.0 and has not replaced the live preview.

## Implemented in source

- React + TypeScript + Vite interface and Cloudflare Worker entry point.
- Local curriculum profile with Zod validation.
- Browser-local notes and study planner.
- Data export and selective local-data clearing.
- Honest browser capability reporting; local model installation and inference remain marked unavailable.
- Official CBSE and NCERT portal links; no invented chapter lists.
- Vitest unit tests and Playwright smoke-test scaffolding.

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

The dependency install and all package-based checks remain unverified in the current build environment because package-registry access timed out. Do not deploy 0.2.0 until these checks pass.

## Cloudflare

The app uses the Cloudflare Vite plugin, Worker Static Assets and `wrangler.jsonc`. Run `npm run cf-typegen` after installing dependencies to generate binding types. Keep secrets in Cloudflare-managed secret storage; never commit `.dev.vars` or `.env`.

## Not yet implemented

Official curriculum ingestion/approval, local model downloads and actual inference, AI tutor, quizzes, flashcards, document/image processing, cloud sync, PWA and administration are not complete. The UI must not imply otherwise.

See [ROADMAP.md](ROADMAP.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), [architecture](docs/ARCHITECTURE.md) and [CHANGELOG.md](CHANGELOG.md).
