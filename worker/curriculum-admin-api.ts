import { z } from "zod";
import {
  applyCurriculumReviewCommand,
  CurriculumReviewError,
  type CurriculumReviewCommand,
  type CurriculumReviewRecord,
} from "../src/domain/curriculum-review";
import {
  verificationStatusSchema,
  type VerificationStatus,
} from "../src/domain/curriculum";
import {
  authenticateCurriculumAdminRequest,
  AdminAuthorizationError,
  type CurriculumAdminEnvironment,
} from "./admin-auth";
import {
  listCurriculumReviewRecords,
  loadCurriculumReviewRecord,
  persistCurriculumReviewTransition,
  CurriculumReviewPersistenceError,
} from "./curriculum-review-repository";

const MAX_JSON_BODY_BYTES = 8 * 1024;
const MAX_PAGE_SIZE = 100;
const noteSchema = z.string().trim().min(1).max(2_000);
const optionalNoteSchema = noteSchema.optional();

const adminActionBodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("submit_for_validation"), note: optionalNoteSchema }).strict(),
  z.object({ action: z.literal("validate"), note: optionalNoteSchema }).strict(),
  z.object({ action: z.literal("submit_for_approval"), note: optionalNoteSchema }).strict(),
  z.object({ action: z.literal("approve"), note: optionalNoteSchema }).strict(),
  z.object({ action: z.literal("publish"), note: optionalNoteSchema }).strict(),
  z.object({ action: z.literal("reject"), reason: noteSchema }).strict(),
  z.object({ action: z.literal("request_reprocessing"), note: noteSchema }).strict(),
  z.object({ action: z.literal("archive"), note: noteSchema }).strict(),
]);

type AdminActionBody = z.infer<typeof adminActionBodySchema>;

export type CurriculumAdminApiErrorCode =
  | "not_found"
  | "method_not_allowed"
  | "invalid_request"
  | "cross_origin_request"
  | "invalid_json"
  | "body_too_large"
  | "unsupported_content_type"
  | "not_found_record"
  | "conflict"
  | "forbidden"
  | "service_unavailable"
  | "internal_error";

export class CurriculumAdminApiInputError extends Error {
  constructor(
    public readonly code: "cross_origin_request" | "invalid_json" | "body_too_large" | "unsupported_content_type",
    public readonly status: 400 | 403 | 413 | 415,
    message: string,
  ) {
    super(message);
    this.name = "CurriculumAdminApiInputError";
  }
}

function jsonResponse(body: unknown, status = 200, extraHeaders: HeadersInit = {}): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(
  status: number,
  code: CurriculumAdminApiErrorCode,
  message: string,
  headers: HeadersInit = {},
): Response {
  return jsonResponse({ error: { code, message } }, status, headers);
}

function parseIntegerParam(value: string | null, fallback: number, minimum: number, maximum: number): number | null {
  if (value === null) return fallback;
  if (!/^(0|[1-9][0-9]*)$/u.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return null;
  return parsed;
}

async function readBoundedJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new CurriculumAdminApiInputError(
      "unsupported_content_type",
      415,
      "The request must use application/json.",
    );
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^(0|[1-9][0-9]*)$/u.test(declaredLength) || Number(declaredLength) > MAX_JSON_BODY_BYTES) {
      throw new CurriculumAdminApiInputError(
        "body_too_large",
        413,
        "The request body exceeds the permitted size.",
      );
    }
  }

  if (!request.body) {
    throw new CurriculumAdminApiInputError("invalid_json", 400, "A JSON body is required.");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_JSON_BODY_BYTES) {
        await reader.cancel();
        throw new CurriculumAdminApiInputError(
          "body_too_large",
          413,
          "The request body exceeds the permitted size.",
        );
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    throw new CurriculumAdminApiInputError("invalid_json", 400, "A JSON body is required.");
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8").decode(combined);
    const roundTrip = new TextEncoder().encode(text);
    const sameBytes = roundTrip.byteLength === combined.byteLength
      && roundTrip.every((value, index) => value === combined[index]);
    if (!sameBytes) {
      throw new CurriculumAdminApiInputError(
        "invalid_json",
        400,
        "The request body must be valid UTF-8 JSON.",
      );
    }
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof CurriculumAdminApiInputError) throw error;
    throw new CurriculumAdminApiInputError("invalid_json", 400, "The request body must be valid UTF-8 JSON.");
  }
}

function toDomainCommand(
  body: AdminActionBody,
  actor: { id: string; role: "reviewer" | "administrator" },
): CurriculumReviewCommand {
  const common = {
    eventId: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    actor,
  };

  switch (body.action) {
    case "submit_for_validation":
      return { ...common, type: body.action, ...(body.note ? { note: body.note } : {}) };
    case "validate":
      return { ...common, type: body.action, ...(body.note ? { note: body.note } : {}) };
    case "submit_for_approval":
      return { ...common, type: body.action, ...(body.note ? { note: body.note } : {}) };
    case "approve":
      return { ...common, type: body.action, ...(body.note ? { note: body.note } : {}) };
    case "publish":
      return { ...common, type: body.action, ...(body.note ? { note: body.note } : {}) };
    case "reject":
      return { ...common, type: body.action, reason: body.reason };
    case "request_reprocessing":
      return { ...common, type: body.action, note: body.note };
    case "archive":
      return { ...common, type: body.action, note: body.note };
    default: {
      const exhaustive: never = body;
      throw new TypeError("Unsupported curriculum admin action: " + String(exhaustive));
    }
  }
}

function mapError(error: unknown): Response {
  if (error instanceof AdminAuthorizationError) {
    const code = error.code === "identity_not_provisioned" || error.code === "identity_disabled"
      ? "forbidden"
      : error.code === "not_configured" || error.code === "jwks_unavailable" || error.code === "database_unavailable"
        ? "service_unavailable"
        : "forbidden";
    return errorResponse(error.status, code, error.message);
  }

  if (error instanceof CurriculumAdminApiInputError) {
    return errorResponse(error.status, error.code, error.message);
  }

  if (error instanceof CurriculumReviewError) {
    if (error.code === "forbidden") return errorResponse(403, "forbidden", error.message);
    if (
      error.code === "invalid_transition"
      || error.code === "incomplete_extraction"
      || error.code === "duplicate_event"
    ) {
      return errorResponse(409, "conflict", error.message);
    }
    return errorResponse(400, "invalid_request", error.message);
  }

  if (error instanceof CurriculumReviewPersistenceError) {
    if (error.code === "write_conflict") return errorResponse(409, "conflict", error.message);
    if (error.code === "invalid_transition" || error.code === "invalid_record") {
      return errorResponse(400, "invalid_request", error.message);
    }
    return errorResponse(503, "service_unavailable", "Curriculum review storage is temporarily unavailable.");
  }

  return errorResponse(500, "internal_error", "The curriculum review request could not be completed.");
}

function routeSegments(pathname: string): string[] | null {
  const prefix = "/api/admin/curriculum/reviews";
  if (pathname === prefix) return [];
  if (!pathname.startsWith(prefix + "/")) return null;

  try {
    return pathname.slice(prefix.length + 1).split("/").map((segment) => decodeURIComponent(segment));
  } catch {
    return [];
  }
}

function validDocumentId(value: string): boolean {
  return /^[A-Za-z0-9._:-]{1,200}$/u.test(value);
}

function verifySameOriginWrite(request: Request): void {
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  if (!origin || origin !== requestOrigin) {
    throw new CurriculumAdminApiInputError(
      "cross_origin_request",
      403,
      "Cross-origin curriculum administration writes are not allowed.",
    );
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite !== null && fetchSite !== "same-origin") {
    throw new CurriculumAdminApiInputError(
      "cross_origin_request",
      403,
      "Cross-site curriculum administration writes are not allowed.",
    );
  }
}

export interface CurriculumAdminApiEnvironment extends CurriculumAdminEnvironment {}

/**
 * Internal, unmounted curriculum admin handler. The deployment Worker does
 * not call this function until its Access application and D1 binding exist.
 * Every request is authenticated and role-derived from the verified Access
 * subject; request bodies cannot set actor IDs or roles.
 */
export async function handleCurriculumAdminApiRequest(
  request: Request,
  env: CurriculumAdminApiEnvironment,
  authOptions: { fetcher?: typeof fetch; nowMs?: number } = {},
): Promise<Response> {
  const segments = routeSegments(new URL(request.url).pathname);
  if (segments === null) return errorResponse(404, "not_found", "Not found.");

  try {
    const admin = await authenticateCurriculumAdminRequest(request, env, authOptions);

    if (segments.length === 0) {
      if (request.method !== "GET") {
        return errorResponse(405, "method_not_allowed", "This route only accepts GET.", {
          allow: "GET",
        });
      }

      const url = new URL(request.url);
      const limit = parseIntegerParam(url.searchParams.get("limit"), 25, 1, MAX_PAGE_SIZE);
      const offset = parseIntegerParam(url.searchParams.get("offset"), 0, 0, 10_000_000);
      const statuses = url.searchParams.getAll("status");

      if (
        limit === null
        || offset === null
        || statuses.length > 11
        || (statuses.length > 0 && !verificationStatusSchema.array().safeParse(statuses).success)
      ) {
        return errorResponse(400, "invalid_request", "The review queue filters are invalid.");
      }

      const result = await listCurriculumReviewRecords(env.DB, {
        limit,
        offset,
        ...(statuses.length > 0 ? { statuses: statuses as VerificationStatus[] } : {}),
      });
      return jsonResponse(result);
    }

    if (segments.length === 1 && validDocumentId(segments[0]!) && request.method === "GET") {
      const record = await loadCurriculumReviewRecord(env.DB, segments[0]!);
      if (!record) return errorResponse(404, "not_found_record", "The review record was not found.");
      return jsonResponse({ record });
    }

    if (segments.length === 2 && validDocumentId(segments[0]!) && segments[1] === "actions") {
      if (request.method !== "POST") {
        return errorResponse(405, "method_not_allowed", "This route only accepts POST.", {
          allow: "POST",
        });
      }

      verifySameOriginWrite(request);
      const bodyResult = adminActionBodySchema.safeParse(await readBoundedJson(request));
      if (!bodyResult.success) {
        return errorResponse(400, "invalid_request", "The curriculum review action payload is invalid.");
      }

      const previous = await loadCurriculumReviewRecord(env.DB, segments[0]!);
      if (!previous) return errorResponse(404, "not_found_record", "The review record was not found.");

      const command = toDomainCommand(bodyResult.data, { id: admin.id, role: admin.role });
      const next: CurriculumReviewRecord = applyCurriculumReviewCommand(previous, command);
      await persistCurriculumReviewTransition(env.DB, previous, next);

      const event = next.auditTrail[next.auditTrail.length - 1]!;
      return jsonResponse({
        documentId: next.document.id,
        verificationStatus: next.verificationStatus,
        updatedAt: next.updatedAt,
        event,
      });
    }

    return errorResponse(404, "not_found", "Not found.");
  } catch (error) {
    return mapError(error);
  }
}
