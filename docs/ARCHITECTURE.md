# Architecture

## Current approach

React + TypeScript SPA built with Vite and deployed as Cloudflare Workers Static Assets. The Worker is a narrow API boundary.

## Layers

- **Presentation:** `src/App.tsx` and `src/styles/global.css`.
- **Domain:** `src/domain/` contains curriculum profile validation, task operations and curriculum provenance rules.
- **Local persistence:** `src/services/local-store.ts` owns versioned browser storage keys. Move structured data to IndexedDB as size and query needs justify it.
- **Device capabilities:** `src/services/device-capabilities.ts` reports browser-exposed APIs; it does not infer exact RAM or model readiness.
- **Worker API:** `worker/index.ts` handles `/api/*` and serves the Vite-built client through the assets binding.
- **Quality:** Vitest covers domain rules; Playwright covers important browser flows; GitHub Actions runs the checks on pushes and pull requests.

## Data rules

1. Curriculum documents must come from approved official HTTPS domains and retain retrieval metadata and a content hash.
2. Chapters must point to a source document and page. Publication is blocked until the source and chapter have approved states and the page reference is valid.
3. Automated extraction is not approval. Human review is required before publishing curriculum records.
4. Personal learning data stays in the browser unless a future sync feature implements authentication, ownership, conflict and deletion semantics.
5. Browser API availability is not proof that a model is installed, compatible or initialized.

## Cloudflare resources

The first thin slice needs Workers and Static Assets only. Add D1, R2, Queues, Workflows or Vectorize only when a concrete requirement and retention policy justify them. R2 was not enabled on the connected account during initial provisioning.
