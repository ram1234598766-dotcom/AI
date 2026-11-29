import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  applyCurriculumReviewCommand,
  createCurriculumReviewRecord,
  type CurriculumReviewRecord,
} from "../../../src/domain/curriculum-review";
import {
  persistCurriculumReviewTransition,
  persistNewCurriculumReviewRecord,
  loadCurriculumReviewRecord,
} from "../../../worker/curriculum-review-repository";
import { handleCurriculumAdminApiRequest } from "../../../worker/curriculum-admin-api";
import type { CurriculumAdminEnvironment } from "../../../worker/admin-auth";

const db = env.DB;
const ISSUER = "https://admin-api-tests.cloudflareaccess.com";
const AUDIENCE = "curriculum-admin-api-tests";

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/gu, "").replace(/\+/gu, "-").replace(/\//gu, "_");
}

function jsonSegment(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function ownedBuffer(bytes: Uint8Array): ArrayBuffer {
  const result = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(result).set(bytes);
  return result;
}

async function createAdminSession(role: "reviewer" | "administrator"): Promise<{
  subject: string;
  token: string;
  fetcher: typeof fetch;
  env: CurriculumAdminEnvironment;
}> {
  const subject = "api-" + crypto.randomUUID();
  const email = subject + "@example.test";
  const keyPair = await crypto.subtle.generateKey(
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
  const jwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const timestamp = new Date().toISOString();

  await db.prepare(
    "INSERT INTO curriculum_admin_accounts (access_subject,email,role,is_active,provisioned_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
  ).bind(subject, email, role, 1, "api-test-operator", timestamp, timestamp).run();

  const now = Math.floor(Date.now() / 1000);
  const header = jsonSegment({ alg: "RS256", kid, typ: "JWT" });
  const claims = jsonSegment({
    iss: ISSUER,
    aud: [AUDIENCE],
    sub: subject,
    email,
    iat: now - 10,
    exp: now + 300,
  });
  const input = new TextEncoder().encode(header + "." + claims);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    keyPair.privateKey,
    ownedBuffer(input),
  );
  const token = header + "." + claims + "." + base64Url(new Uint8Array(signature));
  const fetcher: typeof fetch = async () => new Response(
    JSON.stringify({
      keys: [{ ...jwk, kid, alg: "RS256", use: "sig", key_ops: ["verify"] }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

  return {
    subject,
    token,
    fetcher,
    env: {
      DB: db,
      ADMIN_ACCESS_ISSUER: ISSUER,
      ADMIN_ACCESS_AUD: AUDIENCE,
    },
  };
}

function createCommand(
  record: CurriculumReviewRecord,
  type: "retrieve" | "extract" | "submit_for_validation" | "validate" | "submit_for_approval",
  occurredAt: string,
  actor: { id: string; role: "system" | "reviewer" | "administrator" },
): CurriculumReviewRecord {
  const eventId = "seed-" + crypto.randomUUID();
  let command: unknown;

  if (type === "retrieve") {
    command = {
      type,
      eventId,
      occurredAt,
      actor,
      retrieval: {
        finalUrl: "https://cbseacademic.nic.in/curriculum.pdf",
        retrievedAt: occurredAt,
        contentSha256: "c".repeat(64),
        byteLength: 1024,
        contentType: "application/pdf",
      },
    };
  } else if (type === "extract") {
    command = {
      type,
      eventId,
      occurredAt,
      actor,
      extraction: {
        extractionMethod: "pdfjs_text_layer",
        pageCount: 2,
        textPageCount: 2,
        noTextLayerPageCount: 0,
        extractionStatus: "complete",
        reviewFlags: [],
      },
    };
  } else {
    command = { type, eventId, occurredAt, actor };
  }

  return applyCurriculumReviewCommand(record, command);
}

async function seedReviewRecord(
  reviewerId: string,
  target: "awaiting_validation" | "awaiting_approval",
): Promise<string> {
  const docId = "api-review-" + crypto.randomUUID();
  const start = Date.now() - 12_000;
  const time = (seconds: number) => new Date(start + seconds * 1000).toISOString();

  let record = createCurriculumReviewRecord({
    document: {
      id: docId,
      title: "API test curriculum document",
      sourceUrl: "https://cbseacademic.nic.in/curriculum.pdf",
      academicSession: "2026–27",
      documentType: "curriculum",
    },
    eventId: docId + "-detected",
    occurredAt: time(0),
    actor: { id: "ingestion-worker", role: "system" },
  });
  await persistNewCurriculumReviewRecord(db, record);

  let next = createCommand(record, "retrieve", time(1), { id: "ingestion-worker", role: "system" });
  await persistCurriculumReviewTransition(db, record, next);
  record = next;

  next = createCommand(record, "extract", time(2), { id: "ingestion-worker", role: "system" });
  await persistCurriculumReviewTransition(db, record, next);
  record = next;

  next = createCommand(record, "submit_for_validation", time(3), { id: reviewerId, role: "reviewer" });
  await persistCurriculumReviewTransition(db, record, next);
  record = next;

  if (target === "awaiting_approval") {
    next = createCommand(record, "validate", time(4), { id: reviewerId, role: "reviewer" });
    await persistCurriculumReviewTransition(db, record, next);
    record = next;

    next = createCommand(record, "submit_for_approval", time(5), { id: reviewerId, role: "reviewer" });
    await persistCurriculumReviewTransition(db, record, next);
  }

  return docId;
}

function adminRequest(
  token: string,
  method: string,
  url: string,
  body?: string,
  origin = "https://admin.example.test",
): Request {
  const headers = new Headers({
    "Cf-Access-Jwt-Assertion": token,
    origin,
  });
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
  });
}

describe("curriculum admin API handler", () => {
  it("lists the review queue only for a verified, provisioned identity", async () => {
    const session = await createAdminSession("reviewer");
    const documentId = await seedReviewRecord(session.subject, "awaiting_validation");
    const request = adminRequest(
      session.token,
      "GET",
      "https://admin.example.test/api/admin/curriculum/reviews?status=awaiting_validation&limit=10",
    );

    const response = await handleCurriculumAdminApiRequest(request, session.env, {
      fetcher: session.fetcher,
    });
    const body = await response.json() as {
      records: Array<{ document: { id: string }; verificationStatus: string }>;
      total: number;
    };

    expect(response.status).toBe(200);
    expect(body.records.some((item) =>
      item.document.id === documentId && item.verificationStatus === "awaiting_validation"
    )).toBe(true);
    expect(body.total).toBeGreaterThanOrEqual(1);
  });

  it("records the verified Access subject as the reviewer, not a client-supplied actor", async () => {
    const session = await createAdminSession("reviewer");
    const documentId = await seedReviewRecord(session.subject, "awaiting_validation");
    const request = adminRequest(
      session.token,
      "POST",
      "https://admin.example.test/api/admin/curriculum/reviews/" + documentId + "/actions",
      JSON.stringify({ action: "validate", note: "Pages and extraction checked." }),
    );

    const response = await handleCurriculumAdminApiRequest(request, session.env, {
      fetcher: session.fetcher,
    });
    const stored = await loadCurriculumReviewRecord(db, documentId);

    expect(response.status).toBe(200);
    expect(stored?.verificationStatus).toBe("validated");
    expect(stored?.reviewerId).toBe(session.subject);
    expect(stored?.auditTrail.at(-1)?.actorId).toBe(session.subject);
    expect(stored?.auditTrail.at(-1)?.actorRole).toBe("reviewer");
  });

  it("prevents a reviewer from approving and leaves the D1 state unchanged", async () => {
    const session = await createAdminSession("reviewer");
    const documentId = await seedReviewRecord(session.subject, "awaiting_approval");
    const request = adminRequest(
      session.token,
      "POST",
      "https://admin.example.test/api/admin/curriculum/reviews/" + documentId + "/actions",
      JSON.stringify({ action: "approve" }),
    );

    const response = await handleCurriculumAdminApiRequest(request, session.env, {
      fetcher: session.fetcher,
    });
    const stored = await loadCurriculumReviewRecord(db, documentId);
    const body = await response.json() as { error: { code: string } };

    expect(response.status).toBe(403);
    expect(body.error.code).toBe("forbidden");
    expect(stored?.verificationStatus).toBe("awaiting_approval");
    expect(stored?.approvedBy).toBeUndefined();
  });

  it("rejects client-supplied actor or role fields", async () => {
    const session = await createAdminSession("reviewer");
    const documentId = await seedReviewRecord(session.subject, "awaiting_validation");
    const request = adminRequest(
      session.token,
      "POST",
      "https://admin.example.test/api/admin/curriculum/reviews/" + documentId + "/actions",
      JSON.stringify({
        action: "validate",
        actor: { id: "attacker", role: "administrator" },
      }),
    );

    const response = await handleCurriculumAdminApiRequest(request, session.env, {
      fetcher: session.fetcher,
    });
    const stored = await loadCurriculumReviewRecord(db, documentId);

    expect(response.status).toBe(400);
    expect(stored?.verificationStatus).toBe("awaiting_validation");
  });

  it("blocks cross-origin writes and leaves the review queue unchanged", async () => {
    const session = await createAdminSession("reviewer");
    const documentId = await seedReviewRecord(session.subject, "awaiting_validation");
    const request = adminRequest(
      session.token,
      "POST",
      "https://admin.example.test/api/admin/curriculum/reviews/" + documentId + "/actions",
      JSON.stringify({ action: "validate" }),
      "https://attacker.example",
    );

    const response = await handleCurriculumAdminApiRequest(request, session.env, {
      fetcher: session.fetcher,
    });
    const stored = await loadCurriculumReviewRecord(db, documentId);

    expect(response.status).toBe(403);
    expect(stored?.verificationStatus).toBe("awaiting_validation");
  });

  it("rejects missing Access assertions and oversized JSON bodies", async () => {
    const session = await createAdminSession("reviewer");
    const missing = new Request("https://admin.example.test/api/admin/curriculum/reviews");
    const missingResponse = await handleCurriculumAdminApiRequest(missing, session.env, {
      fetcher: session.fetcher,
    });

    const oversized = adminRequest(
      session.token,
      "POST",
      "https://admin.example.test/api/admin/curriculum/reviews/any-document/actions",
      JSON.stringify({ action: "reject", reason: "x".repeat(9000) }),
    );
    const oversizedResponse = await handleCurriculumAdminApiRequest(oversized, session.env, {
      fetcher: session.fetcher,
    });

    const missingBody = await missingResponse.json() as { error: { code: string } };
    expect(missingResponse.status).toBe(401);
    expect(missingBody.error.code).toBe("unauthorized");
    expect(oversizedResponse.status).toBe(413);
  });
});
