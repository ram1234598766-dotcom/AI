# Curriculum verification and review workflow

## Implemented domain workflow

`src/domain/curriculum-review.ts` implements the verification states listed in the MVP specification:

`detected → retrieved → extracted → awaiting_validation → validated → awaiting_approval → approved → published`

Additional outcomes are `extraction_failed`, `rejected` and `archived`. An authorized reviewer can request reprocessing for an extraction failure, rejected record or record that needs its extracted content reviewed again. Reprocessing clears stale extraction/review/approval fields but retains the retrieval provenance and appends an audit event.

## Provenance and audit history

Each review record retains:
- The source document ID, title, official URL, academic session and document type.
- Final retrieval URL, timestamp, exact-byte SHA-256, byte length and content type.
- Extraction method, page count, number of pages with text, number without a text layer, completeness and review flags.
- Validator, approver and publisher identities where those actions occurred.
- Append-only workflow events recording action, actor ID/role, previous and next status, timestamp and optional review note.

A partial extraction cannot be submitted for validation. Every source page must be accounted for in the extraction summary. Rejection and reprocessing require an explanatory note. Rejected or archived entries are not published.

## Authorization boundary — not implemented yet

This is a pure domain state machine with schema validation; it is not authentication. The role included in a command is only safe when the caller derives it from a trusted server-side identity provider. Never trust a browser-supplied `actor.role` or `actor.id`. Do not expose admin actions until server-side authentication, authorization, CSRF/request-origin protections where applicable, rate limits, persistent storage and audit-log integrity are in place.

The MVP expects administrators to manage curriculum and authorized reviewers to review it. The current domain layer treats `reviewer` and `administrator` as input claims; it does not provision accounts, verify identity or enforce account membership.

## Publication boundary

This state machine records a document-level workflow. It does not parse curriculum chapters, approve a chapter's factual meaning or publish curriculum content to students. The existing chapter publication gate still checks source-document approval and page references. A future persistence/API layer must make document approval and curriculum chapter publication atomic, auditable and versioned.

## Not implemented

- Login, session management, administrator provisioning or role assignment.
- Cloudflare Access integration or server-side authorization middleware.
- D1 schema, transactional persistence or durable audit storage.
- Admin dashboard/review UI or API endpoints.
- Version rollback and impact notifications.
- OCR or table reconstruction.
