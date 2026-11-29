# Architecture

## Current approach

React + TypeScript SPA built with Vite and deployed as Cloudflare Workers Static Assets. The Worker is a narrow API boundary.

## Layers

- **Presentation:** `src/App.tsx` and `src/styles/global.css`.
- **Domain:** `src/domain/` contains curriculum profile validation and pure task operations.
- **Local persistence:** `src/services/local-store.ts` owns versioned browser storage keys. Move to IndexedDB as data size and query requirements justify it.
- **Device capabilities:** `src/services/device-capabilities.ts` reports browser-exposed APIs; it does not infer exact RAM or model readiness.
- **Worker API:** `worker/index.ts` handles `/api/*` and serves the Vite-built client through the assets binding.
- **Quality:** Vitest covers domain logic; Playwright covers important browser flows.

## Data rules

1. Curriculum content must be retrieved from official sources and retain document/page provenance before publication.
2. Personal learning data stays in the browser unless a future cloud-sync feature has authentication, ownership, conflict and deletion semantics.
3. Browser API availability is not proof that a model is installed, compatible or initialized.
4. Worker routes validate input and avoid exposing stack traces.

## Cloudflare resources

The first thin slice needs Workers and Static Assets only. Add D1, R2, Queues, Workflows or Vectorize only when a concrete requirement and retention policy justify them. R2 was not enabled on the connected account during initial provisioning.
