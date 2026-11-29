import { z } from "zod";

export type CurriculumAdminRole = "reviewer" | "administrator";

export type AdminAuthorizationErrorCode =
  | "not_configured"
  | "missing_assertion"
  | "invalid_assertion"
  | "jwks_unavailable"
  | "identity_not_provisioned"
  | "identity_disabled"
  | "database_unavailable";

export class AdminAuthorizationError extends Error {
  constructor(
    public readonly code: AdminAuthorizationErrorCode,
    public readonly status: 401 | 403 | 503,
    message: string,
  ) {
    super(message);
    this.name = "AdminAuthorizationError";
  }
}

const headerSchema = z.object({
  alg: z.literal("RS256"),
  kid: z.string().min(1).max(200),
  typ: z.string().optional(),
});

const claimsSchema = z.object({
  iss: z.string().url(),
  aud: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  sub: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  exp: z.number().int().positive(),
  iat: z.number().int().nonnegative().optional(),
  nbf: z.number().int().nonnegative().optional(),
}).passthrough();

type AccessClaims = z.infer<typeof claimsSchema>;

interface AccessJwk {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  key_ops?: string[];
  n?: string;
  e?: string;
}

interface AccessJwkSet {
  keys?: AccessJwk[];
}

export interface AccessJwtVerificationOptions {
  fetcher?: typeof fetch;
  nowMs?: number;
  clockSkewSeconds?: number;
}

export interface VerifiedAccessIdentity {
  subject: string;
  email: string;
  issuer: string;
  audience: string;
  expiresAt: number;
}

export interface CurriculumAdminEnvironment {
  DB: D1Database;
  ADMIN_ACCESS_ISSUER?: string;
  ADMIN_ACCESS_AUD?: string;
}

export interface AuthenticatedCurriculumAdmin {
  id: string;
  email: string;
  role: CurriculumAdminRole;
}

interface AdminAccountRow {
  access_subject: string;
  email: string;
  role: CurriculumAdminRole;
  is_active: number;
}

function invalidAssertion(message = "The Access assertion is invalid."): AdminAuthorizationError {
  return new AdminAuthorizationError("invalid_assertion", 401, message);
}

function decodeBase64Url(segment: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/u.test(segment)) throw invalidAssertion();
  const base64 = segment.replace(/-/gu, "+").replace(/_/gu, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  try {
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    throw invalidAssertion();
  }
}

function decodeJsonSegment(segment: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(segment))) as unknown;
  } catch (error) {
    if (error instanceof AdminAuthorizationError) throw error;
    throw invalidAssertion();
  }
}

function ownedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const result = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(result).set(bytes);
  return result;
}

function validateIssuer(value: string): string {
  try {
    const url = new URL(value);
    const isTeamDomain = url.hostname.endsWith(".cloudflareaccess.com")
      && url.hostname.length > ".cloudflareaccess.com".length;
    if (
      url.protocol !== "https:"
      || !isTeamDomain
      || url.username !== ""
      || url.password !== ""
      || url.port !== ""
      || (url.pathname !== "" && url.pathname !== "/")
      || url.search !== ""
      || url.hash !== ""
    ) {
      throw new Error("Unsupported Cloudflare Access issuer.");
    }
    return url.origin;
  } catch {
    throw new AdminAuthorizationError(
      "not_configured",
      503,
      "Cloudflare Access issuer configuration is invalid.",
    );
  }
}

function selectPublicJwk(keys: AccessJwk[], kid: string): JsonWebKey {
  if (keys.length > 50) throw invalidAssertion();
  const match = keys.find((key) =>
    key.kid === kid
    && key.kty === "RSA"
    && (key.alg === undefined || key.alg === "RS256")
    && (key.use === undefined || key.use === "sig")
    && (key.key_ops === undefined || key.key_ops.includes("verify"))
    && typeof key.n === "string"
    && typeof key.e === "string"
  );
  if (!match) throw invalidAssertion("No matching Access signing key was found.");
  return match as JsonWebKey;
}

/**
 * Verify a Cloudflare Access assertion against the public JWK set served by
 * the configured Access team. No identity or role claim is trusted before
 * signature, issuer, audience and temporal checks all pass.
 */
export async function verifyCloudflareAccessAssertion(
  token: string,
  configuration: { issuer?: string; audience?: string },
  options: AccessJwtVerificationOptions = {},
): Promise<VerifiedAccessIdentity> {
  if (!configuration.issuer?.trim() || !configuration.audience?.trim()) {
    throw new AdminAuthorizationError(
      "not_configured",
      503,
      "Cloudflare Access issuer and audience must be configured.",
    );
  }

  const issuer = validateIssuer(configuration.issuer.trim());
  const audience = configuration.audience.trim();

  if (token.length < 20 || token.length > 16_384) throw invalidAssertion();
  const segments = token.split(".");
  if (segments.length !== 3 || segments.some((segment) => segment.length === 0)) {
    throw invalidAssertion();
  }

  const encodedHeader = segments[0]!;
  const encodedClaims = segments[1]!;
  const encodedSignature = segments[2]!;
  const parsedHeader = headerSchema.safeParse(decodeJsonSegment(encodedHeader));
  const parsedClaims = claimsSchema.safeParse(decodeJsonSegment(encodedClaims));

  if (!parsedHeader.success || !parsedClaims.success) throw invalidAssertion();
  if (parsedHeader.data.typ !== undefined && parsedHeader.data.typ.toUpperCase() !== "JWT") {
    throw invalidAssertion();
  }

  const fetcher = options.fetcher ?? fetch;
  let keySet: AccessJwkSet;
  try {
    const keysUrl = new URL("/cdn-cgi/access/certs", issuer);
    const response = await fetcher(keysUrl, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      throw new AdminAuthorizationError(
        "jwks_unavailable",
        503,
        "Cloudflare Access signing keys are temporarily unavailable.",
      );
    }

    const body: unknown = await response.json();
    if (
      typeof body !== "object"
      || body === null
      || !("keys" in body)
      || !Array.isArray(body.keys)
    ) {
      throw new AdminAuthorizationError(
        "jwks_unavailable",
        503,
        "Cloudflare Access returned an invalid signing-key document.",
      );
    }
    keySet = body as AccessJwkSet;
  } catch (error) {
    if (error instanceof AdminAuthorizationError) throw error;
    throw new AdminAuthorizationError(
      "jwks_unavailable",
      503,
      "Cloudflare Access signing keys could not be retrieved.",
    );
  }

  const jwk = selectPublicJwk(keySet.keys ?? [], parsedHeader.data.kid);
  let publicKey: CryptoKey;
  try {
    publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    throw invalidAssertion();
  }

  const signingInput = new TextEncoder().encode(encodedHeader + "." + encodedClaims);
  const signature = decodeBase64Url(encodedSignature);
  let valid = false;
  try {
    valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      ownedArrayBuffer(signature),
      ownedArrayBuffer(signingInput),
    );
  } catch {
    throw invalidAssertion();
  }
  if (!valid) throw invalidAssertion();

  const claims: AccessClaims = parsedClaims.data;
  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const clockSkew = options.clockSkewSeconds ?? 60;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];

  if (
    claims.iss !== issuer
    || !audiences.includes(audience)
    || claims.exp <= nowSeconds - clockSkew
    || (claims.nbf !== undefined && claims.nbf > nowSeconds + clockSkew)
    || (claims.iat !== undefined && claims.iat > nowSeconds + clockSkew)
  ) {
    throw invalidAssertion();
  }

  return {
    subject: claims.sub,
    email: claims.email.toLowerCase(),
    issuer,
    audience,
    expiresAt: claims.exp,
  };
}

/**
 * Verify the Access assertion and resolve its subject to an operator-created
 * D1 role record. A valid Access session does not automatically grant admin.
 */
export async function authenticateCurriculumAdminRequest(
  request: Request,
  env: CurriculumAdminEnvironment,
  options: AccessJwtVerificationOptions = {},
): Promise<AuthenticatedCurriculumAdmin> {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) {
    throw new AdminAuthorizationError(
      "missing_assertion",
      401,
      "A Cloudflare Access assertion is required.",
    );
  }

  const identity = await verifyCloudflareAccessAssertion(
    assertion,
    {
      issuer: env.ADMIN_ACCESS_ISSUER,
      audience: env.ADMIN_ACCESS_AUD,
    },
    options,
  );

  let account: AdminAccountRow | null;
  try {
    account = await env.DB.prepare(
      "SELECT access_subject,email,role,is_active FROM curriculum_admin_accounts WHERE access_subject = ? LIMIT 1",
    ).bind(identity.subject).first<AdminAccountRow>();
  } catch {
    throw new AdminAuthorizationError(
      "database_unavailable",
      503,
      "Administrative identity records are temporarily unavailable.",
    );
  }

  if (!account) {
    throw new AdminAuthorizationError(
      "identity_not_provisioned",
      403,
      "This Access identity has not been provisioned for curriculum administration.",
    );
  }

  if (account.is_active !== 1) {
    throw new AdminAuthorizationError(
      "identity_disabled",
      403,
      "This curriculum administration account is disabled.",
    );
  }

  if (account.email.trim().toLowerCase() !== identity.email) {
    throw new AdminAuthorizationError(
      "identity_not_provisioned",
      403,
      "The Access identity does not match its provisioned email address.",
    );
  }

  return {
    id: account.access_subject,
    email: identity.email,
    role: account.role,
  };
}
