# Curriculum verification and review workflow

## Implemented domain workflow

`src/domain/curriculum-review.ts` implements the verification states listed in the MVP specification:

`detected → retrieved → extracted → awaiting_validation → validated → awaiting_approval → approved → published`

Additional outcomes are `extraction_failed`, `rejected` and `archived`. An authorized reviewer can request reprocessing for an extraction failure, rejected record or record that needs its extracted content reviewed again. Reprocessing clears stale extraction/review/approval fields but retains the retrieval provenance and appends an audit event.

## Provenance and audit history

Each review record retains the source document ID, title, official URL, session and document type; final retrieval URL, timestamp, exact-byte SHA-256, byte length and MIME type; extraction method, page count, text/no-text counts, completeness and review flags; validator, approver and publisher identities; and append-only workflow events with action, actor, prior/next status, timestamp and optional note.

A partial extraction cannot be submitted for validation. Every source page must be accounted for in the extraction summary. Rejection and reprocessing require an explanatory note. Rejected or archived entries are not published.

## D1 migration and repository — implemented, not deployed

`migrations/0001_curriculum_review.sql` defines the review document and audit event tables, indexes, source/status/provenance constraints, foreign keys, append-only event triggers and a state-sequence trigger.

`worker/curriculum-review-repository.ts` contains internal persistence functions:
- Create a detected record with its first audit event in one D1 batch.
- Persist one state transition and its event together in a D1 batch.
- Use an optimistic state/timestamp condition to detect concurrent/stale transitions.
- Load one record with its ordered event history.
- List records in a bounded, paginated, status-filtered review queue.

The adapter validates stored records with the same Zod schema as the domain state machine. Dynamic SQL values use prepared-statement bindings. The migration was smoke-tested with SQLite, foreign-key checks enabled. D1 repository unit tests use a mocked D1 API; the schema has not been applied to a real Cloudflare D1 database, and no binding has been added.

## Authorization boundary — not implemented yet

This is domain/persistence logic, not authentication. The role included in a command is safe only when supplied from a trusted server-side identity provider. Never trust a browser-supplied `actor.role` or `actor.id`. Do not expose admin actions until server-side authentication, authorization, CSRF/request-origin protections where applicable, rate limits, persistent storage and audit-log integrity are in place.

The current domain layer treats `reviewer` and `administrator` as input claims; it does not provision accounts, verify identity or enforce account membership. The D1 repository is not an API endpoint.

## Publication boundary

This state machine records a document-level workflow. It does not parse curriculum chapters, approve a chapter's factual meaning or publish curriculum content to students. The existing chapter publication gate checks source-document approval and page references. A future persistence/API layer must make document approval and curriculum chapter publication atomic, auditable and versioned.

## Not implemented

- Login, session management, administrator provisioning or role assignment.
- Cloudflare Access/JWT validation or server-side authorization middleware.
- D1 database provisioning, remote migration or Worker binding.
- Real D1 integration tests.
- Admin dashboard/review UI or API endpoints.
- Version rollback and impact notifications.
- OCR or table reconstruction.
