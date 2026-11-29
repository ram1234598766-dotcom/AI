# Curriculum administrator authentication

## Security flow

A curriculum administrator request must pass two independent checks:

1. Cloudflare Access authenticates the person at the application boundary.
2. The Worker validates the signed Access assertion and looks up the verified subject in the D1 administrator allowlist.

A valid Access login does not automatically grant a reviewer or administrator role. The role comes only from an active, explicitly provisioned D1 record.

The implementation is in worker/admin-auth.ts. The verifier reads the Cf-Access-Jwt-Assertion header, validates its RS256 signature using the JWK set from the configured Access team, checks issuer, audience and JWT time claims, then queries curriculum_admin_accounts by verified subject. The provisioned email must also match the signed email claim.

Cloudflare recommends validating the Cf-Access-Jwt-Assertion header and matching the kid from the JWT to a key in the team's signing-key set. Access rotates its signing keys; do not hard-code a public key. See:
https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/

## Required deployment configuration

Before connecting this module to an admin route, configure:

- ADMIN_ACCESS_ISSUER: the exact HTTPS team issuer, for example https://your-team.cloudflareaccess.com.
- ADMIN_ACCESS_AUD: the application audience tag from the Cloudflare Access application.
- D1 binding named DB, containing the migrations in this repository.

Do not put secrets or live JWTs in source control. The verifier fails closed if either Access setting is absent, the JWKS endpoint cannot be reached, the signature or claims are invalid, or D1 cannot be read.

## Operator-controlled role provisioning

Migration 0002 creates curriculum_admin_accounts. It stores the Access subject, email, role, active flag, provisioning operator and timestamps.

An operator must provision an identity after a dedicated D1 database is created and migrations are applied. Use prepared parameters; the statement shape is:

~~~sql
INSERT INTO curriculum_admin_accounts
  (access_subject, email, role, is_active, provisioned_by, created_at, updated_at)
VALUES
  (?, ?, 'administrator', 1, ?, ?, ?);
~~~

Only assign administrator to trusted maintainers. Reviewers should be assigned reviewer. Never accept a role value from the browser or expose a self-service role-registration endpoint.

## Authorization responsibilities for future API routes

Every admin API request must call authenticateCurriculumAdminRequest and then check the returned role for the specific operation. The domain state machine has additional role checks (reviewer validation, administrator approval and publication), but it is not a substitute for route-level authentication.

Before exposing routes, also add:
- An Access application and restrictive identity/email policy.
- Request-origin/CSRF protections appropriate to the browser request model.
- Rate limits for fetch/reprocess and write operations.
- Audit events written atomically with each state transition.
- A safe bootstrap and revocation process for administrator accounts.
- Tests for unauthorized access and cross-user access.

## What is not configured

- No Cloudflare Access application or policy exists for the live preview.
- ADMIN_ACCESS_ISSUER and ADMIN_ACCESS_AUD have not been set on a Worker.
- No remote D1 database or DB binding is provisioned.
- No admin route calls the verifier.
- No admin UI or account provisioning UI exists.
- The existing 0.1.0 live Worker has not been changed.
