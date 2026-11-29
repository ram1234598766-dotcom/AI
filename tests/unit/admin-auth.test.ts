import { beforeAll, describe, expect, it } from "vitest";
import {
  AdminAuthorizationError,
  verifyCloudflareAccessAssertion,
} from "../../worker/admin-auth";

const ISSUER = "https://sample-team.cloudflareaccess.com";
const AUDIENCE = "curriculum-admin-app";
const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
const KID = "test-access-signing-key";

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/gu, "").replace(/\+/gu, "-").replace(/\//gu, "_");
}

function encodeJson(value: unknown): string {
  return encodeBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const result = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(result).set(bytes);
  return result;
}

async function createToken(
  claimsOverride: Record<string, unknown> = {},
  headerOverride: Record<string, unknown> = {},
): Promise<string> {
  const now = Math.floor(NOW / 1000);
  const header = encodeJson({
    alg: "RS256",
    kid: KID,
    typ: "JWT",
    ...headerOverride,
  });
  const claims = encodeJson({
    iss: ISSUER,
    aud: [AUDIENCE],
    sub: "access-user-123",
    email: "admin@example.com",
    iat: now - 30,
    exp: now + 300,
    ...claimsOverride,
  });
  const input = new TextEncoder().encode(header + "." + claims);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    toArrayBuffer(input),
  );
  return header + "." + claims + "." + encodeBase64Url(new Uint8Array(signature));
}

const fetcher: typeof fetch = async () => new Response(
  JSON.stringify({
    keys: [{ ...publicJwk, kid: KID, alg: "RS256", use: "sig", key_ops: ["verify"] }],
  }),
  { status: 200, headers: { "content-type": "application/json" } },
);

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
});

describe("Cloudflare Access assertion verification", () => {
  it("validates a signed assertion and extracts only its verified identity", async () => {
    const token = await createToken();
    const identity = await verifyCloudflareAccessAssertion(
      token,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    );

    expect(identity).toEqual({
      subject: "access-user-123",
      email: "admin@example.com",
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresAt: Math.floor(NOW / 1000) + 300,
    });
  });

  it("rejects a wrong audience and a wrong issuer", async () => {
    const wrongAudience = await createToken({ aud: ["another-app"] });
    await expect(verifyCloudflareAccessAssertion(
      wrongAudience,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "invalid_assertion", status: 401 });

    const wrongIssuer = await createToken({ iss: "https://other-team.cloudflareaccess.com" });
    await expect(verifyCloudflareAccessAssertion(
      wrongIssuer,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "invalid_assertion", status: 401 });
  });

  it("rejects expired and not-yet-valid tokens", async () => {
    const now = Math.floor(NOW / 1000);
    const expired = await createToken({ exp: now - 300 });
    await expect(verifyCloudflareAccessAssertion(
      expired,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW, clockSkewSeconds: 0 },
    )).rejects.toMatchObject({ code: "invalid_assertion" });

    const future = await createToken({ nbf: now + 300 });
    await expect(verifyCloudflareAccessAssertion(
      future,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW, clockSkewSeconds: 0 },
    )).rejects.toMatchObject({ code: "invalid_assertion" });
  });

  it("rejects tampered signatures, unknown key IDs and unsupported algorithms", async () => {
    const token = await createToken();
    const parts = token.split(".");
    const signature = parts[2]!;
    const changedFirstCharacter = signature[0] === "A" ? "B" : "A";
    parts[2] = changedFirstCharacter + signature.slice(1);

    await expect(verifyCloudflareAccessAssertion(
      parts.join("."),
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "invalid_assertion" });

    const unknownKid = await createToken({}, { kid: "unknown-key" });
    await expect(verifyCloudflareAccessAssertion(
      unknownKid,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "invalid_assertion" });

    const unsupportedAlgorithm = await createToken({}, { alg: "HS256" });
    await expect(verifyCloudflareAccessAssertion(
      unsupportedAlgorithm,
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toThrow(AdminAuthorizationError);
  });

  it("fails closed for invalid issuer configuration and unavailable signing keys", async () => {
    const token = await createToken();
    await expect(verifyCloudflareAccessAssertion(
      token,
      { issuer: "https://example.com", audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "not_configured", status: 503 });

    await expect(verifyCloudflareAccessAssertion(
      token,
      { issuer: ISSUER, audience: AUDIENCE },
      {
        nowMs: NOW,
        fetcher: async () => new Response("unavailable", { status: 503 }),
      },
    )).rejects.toMatchObject({ code: "jwks_unavailable", status: 503 });
  });

  it("rejects malformed tokens and missing application configuration", async () => {
    await expect(verifyCloudflareAccessAssertion(
      "not.a.valid.jwt.with.extra.parts",
      { issuer: ISSUER, audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "invalid_assertion" });

    await expect(verifyCloudflareAccessAssertion(
      "a.b.c",
      { issuer: "", audience: AUDIENCE },
      { fetcher, nowMs: NOW },
    )).rejects.toMatchObject({ code: "not_configured", status: 503 });
  });
});
