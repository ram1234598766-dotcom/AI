# Curriculum administrator authentication and API boundary

## Security flow

A curriculum administrator request must pass two independent checks:

1. Cloudflare Access authenticates the person at the application boundary.
2. The Worker validates the signed Access assertion and looks up the verified subject in the D1 administrator allowlist.

A valid Access login does not automatically grant a reviewer or administrator role. The role comes only from an active, explicitly provisioned D1 record.

The implementation is in worker/admin-auth.ts. It validates the Cf-Access-Jwt-Assertion signature against the configured team's RS256 JWK set, checks issuer, audience and JWT time claims, then queries curriculum_admin_accounts by verified subject. The provisioned email must also match the signed email claim.

Cloudflare recommends validating the Cf-Access-Jwt-Assertion header and matching the kid from the JWT to a key in the team's signing-key set. Access rotates its signing keys; do not hard-code a public key. See:
https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/

## Internal API handler — implemented, not mounted

worker/curriculum-admin-api.ts implements these route shapes for a future protected Worker route:

- GET /api/admin/curriculum/reviews — paginated queue, optional repeated status filters.
- GET /api/admin/curriculum/reviews/{id} — record and audit detail.
- POST /api/admin/curriculum/reviews/{id}/actions — submit/validate, request approval, approve, publish, reject, request reprocessing or archive.

The handler verifies the Access identity and D1 role on each request. It derives actor ID/role from the verified D1 record and never accepts these fields from the browser. It uses strict action schemas, caps JSON at 8 KiB, checks same-origin writes, returns no-store JSON responses and maps invalid/unauthorized/forbidden/conflict/oversize cases to controlled HTTP errors.

Reviewer actions are still constrained by the domain state machine: reviewers can validate/reject but cannot approve or publish. Administrator commands are required for approval, publication and archiving. Retrieval and PDF extraction are intentionally not public admin actions in this handler.

The handler is deliberately not imported by worker/index.ts. No route is publicly reachable until a real Access app/policy, dedicated D1 binding and rate limiting are configured and the non-production deployment is verified.

## Required deployment configuration

Before mounting the handler, configure:

- ADMIN_ACCESS_ISSUER: the exact HTTPS team issuer, for example https://your-team.cloudflareaccess.com.
- ADMIN_ACCESS_AUD: the application audience tag from the Cloudflare Access application.
- D1 binding named DB, containing the migrations in this repository.
- Request rate limits for admin writes, retrieval and reprocessing.
- Same-origin and request security policy suitable for the deployed app domain.

Do not put secrets or live JWTs in source control. The verifier fails closed if issuer/audience is absent, keys cannot be retrieved, signature/claims are invalid, the identity is not provisioned, or D1 cannot be read.

## Operator-controlled role provisioning

Migration 0002 creates curriculum_admin_accounts. An operator provisions the Access subject, email and role after a dedicated D1 database is created and migrations are applied.

Use prepared parameters; the statement shape is:

~~~sql
INSERT INTO curriculum_admin_accounts
  (access_subject, email, role, is_active, provisioned_by, created_at, updated_at)
VALUES
  (?, ?, 'administrator', 1, ?, ?, ?);
~~~

Only assign administrator to trusted maintainers. Reviewers should be assigned reviewer. Never accept a role value from the browser or expose a self-service role-registration endpoint.

## Current deployment state

- No Cloudflare Access application or policy exists for the live preview.
- ADMIN_ACCESS_ISSUER and ADMIN_ACCESS_AUD have not been set on a Worker.
- No remote D1 database or DB binding is provisioned.
- The handler is not mounted and no admin route is public.
- No admin UI or account-provisioning UI exists.
- The existing 0.1.0 live Worker has not been changed.
