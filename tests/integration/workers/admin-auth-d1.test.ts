import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  AdminAuthorizationError,
  authenticateCurriculumAdminRequest,
  type CurriculumAdminEnvironment,
} from "../../../worker/admin-auth";

const ISSUER = "https://integration-team.cloudflareaccess.com";
const AUDIENCE = "curriculum-admin-test";
const db = env.DB;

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

async function makeIdentity(
  subject: string,
  email: string,
  role: "reviewer" | "administrator",
  active = 1,
  provision = true,
): Promise<{
  request: Request;
  fetcher: typeof fetch;
  env: CurriculumAdminEnvironment;
}> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const kid = "key-" + subject;
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);

  if (provision) {
    const timestamp = new Date().toISOString();
    await db.prepare(
      "INSERT INTO curriculum_admin_accounts (access_subject,email,role,is_active,provisioned_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
    ).bind(
      subject,
      email,
      role,
      active,
      "integration-test-operator",
      timestamp,
      timestamp,
    ).run();
  }

  const now = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: "RS256", kid: kid, typ: "JWT" });
  const claims = encodeJson({
    iss: ISSUER,
    aud: [AUDIENCE],
    sub: subject,
    email: email,
    iat: now - 30,
    exp: now + 300,
  });
  const signingInput = new TextEncoder().encode(header + "." + claims);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    pair.privateKey,
    toArrayBuffer(signingInput),
  );
  const token = header + "." + claims + "." + encodeBase64Url(new Uint8Array(signature));
  const fetcher: typeof fetch = async () => new Response(
    JSON.stringify({
      keys: [{ ...jwk, kid: kid, alg: "RS256", use: "sig", key_ops: ["verify"] }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
  const request = new Request("https://admin.example.test/api/admin/curriculum/status", {
    headers: { "Cf-Access-Jwt-Assertion": token },
  });

  return {
    request,
    fetcher,
    env: {
      DB: db,
      ADMIN_ACCESS_ISSUER: ISSUER,
      ADMIN_ACCESS_AUD: AUDIENCE,
    },
  };
}

describe("curriculum administrator identity and role lookup", () => {
  it("grants only the role explicitly provisioned in D1", async () => {
    const subject = "administrator-" + crypto.randomUUID();
    const access = await makeIdentity(subject, "ADMIN@example.com", "administrator");
    const admin = await authenticateCurriculumAdminRequest(access.request, access.env, {
      fetcher: access.fetcher,
    });
    expect(admin).toEqual({
      id: subject,
      email: "admin@example.com",
      role: "administrator",
    });
  });

  it("rejects a valid Access identity that has no D1 role provision", async () => {
    const access = await makeIdentity(
      "unlisted-" + crypto.randomUUID(),
      "student@example.com",
      "reviewer",
      1,
      false,
    );
    await expect(authenticateCurriculumAdminRequest(access.request, access.env, {
      fetcher: access.fetcher,
    })).rejects.toMatchObject({
      code: "identity_not_provisioned",
      status: 403,
    });
  });

  it("rejects disabled admin accounts", async () => {
    const access = await makeIdentity(
      "disabled-" + crypto.randomUUID(),
      "disabled@example.com",
      "reviewer",
      0,
    );
    await expect(authenticateCurriculumAdminRequest(access.request, access.env, {
      fetcher: access.fetcher,
    })).rejects.toMatchObject({
      code: "identity_disabled",
      status: 403,
    });
  });

  it("rejects a missing signed assertion header", async () => {
    const access = await makeIdentity(
      "missing-" + crypto.randomUUID(),
      "missing@example.com",
      "reviewer",
      1,
      false,
    );
    const request = new Request("https://admin.example.test/");
    await expect(authenticateCurriculumAdminRequest(request, access.env, {
      fetcher: access.fetcher,
    })).rejects.toBeInstanceOf(AdminAuthorizationError);
  });

  it("rejects when the signed email differs from the provisioned account", async () => {
    const subject = "email-mismatch-" + crypto.randomUUID();
    const access = await makeIdentity(subject, "signed@example.com", "reviewer");
    await db.prepare("UPDATE curriculum_admin_accounts SET email = ? WHERE access_subject = ?")
      .bind("different@example.com", subject)
      .run();

    await expect(authenticateCurriculumAdminRequest(access.request, access.env, {
      fetcher: access.fetcher,
    })).rejects.toMatchObject({
      code: "identity_not_provisioned",
      status: 403,
    });
  });
});
