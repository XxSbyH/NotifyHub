import { checkRateLimit } from "./state-do";
import { getApiKeyByHash, getSystemSettings } from "./store";
import type { ApiKeyRecord, AppEnv, AuthContext, Result } from "./types";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const REQUEST_BODY_LIMIT_BYTES = 10 * 1024;
export const HMAC_WINDOW_SECONDS = 5 * 60;
const ADMIN_FAIL_LIMIT = 20;
const ADMIN_FAIL_WINDOW_SECONDS = 5 * 60;
const TIMESTAMP_PATTERN = /^\d{9,12}$/;

function fail<T>(error: string, code = 401): Result<T> {
  return { ok: false, error, code };
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function bodySizeBytes(rawBody: string): number {
  return encoder.encode(rawBody).byteLength;
}

export async function readBoundedBody(
  request: Request,
  limitBytes: number = REQUEST_BODY_LIMIT_BYTES,
): Promise<Result<string>> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > limitBytes) {
      return fail("payload_too_large", 413);
    }
  }

  if (request.body === null) {
    return { ok: true, value: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > limitBytes) {
          await reader.cancel();
          return fail("payload_too_large", 413);
        }
        chunks.push(value);
      }
    }
  } catch {
    return fail("invalid_body", 400);
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, value: decoder.decode(combined) };
}

export function timingSafeEqual(provided: string, expected: string): boolean {
  const providedBytes = encoder.encode(provided);
  const expectedBytes = encoder.encode(expected);

  if (providedBytes.byteLength !== expectedBytes.byteLength) {
    return !crypto.subtle.timingSafeEqual(expectedBytes, expectedBytes);
  }

  return crypto.subtle.timingSafeEqual(providedBytes, expectedBytes);
}

export async function hashSha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toHex(digest);
}

export async function createHmacSignature(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `sha256=${toHex(signature)}`;
}

export async function generateApiKeyMaterial(): Promise<{
  plaintext: string;
  prefix: string;
  hash: string;
}> {
  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  const plaintext = `nh_${toHex(randomBytes)}`;
  const prefix = plaintext.slice(0, 11);
  const hash = await hashSha256Hex(plaintext);
  return { plaintext, prefix, hash };
}

function parseBearerToken(header: string | null): string | null {
  if (header === null) {
    return null;
  }
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0] !== "Bearer" || parts[1].length === 0) {
    return null;
  }
  return parts[1];
}

function requestIp(request: Request): string | undefined {
  return request.headers.get("CF-Connecting-IP") ?? undefined;
}

async function validateApiKeyRecord(
  request: Request,
  record: ApiKeyRecord,
  keyHash: string,
  method: "bearer" | "url_key",
): Promise<Result<AuthContext>> {
  if (!timingSafeEqual(keyHash, record.key_hash)) {
    return fail("invalid_token", 401);
  }

  if (!record.enabled) {
    return fail("token_disabled", 403);
  }

  if (method === "url_key" && !record.allow_url_push) {
    return fail("url_push_disabled", 403);
  }

  const ipAddress = requestIp(request);
  if (record.ip_allowlist.length > 0) {
    if (ipAddress === undefined || !record.ip_allowlist.includes(ipAddress)) {
      return fail("ip_not_allowed", 403);
    }
  }

  return {
    ok: true,
    value: {
      method,
      principal: `${method}:${record.id}`,
      keyId: record.id,
      defaultProject: record.default_project,
      defaultTarget: record.default_target,
      allowedTargets: record.allowed_targets,
      rateLimitOverride: record.rate_limit_override,
      ipAddress,
    },
  };
}

async function authenticateApiKey(
  request: Request,
  env: AppEnv,
  rawKey: string,
  method: "bearer" | "url_key",
): Promise<Result<AuthContext>> {
  const keyHash = await hashSha256Hex(rawKey);
  const recordResult = await getApiKeyByHash(env.DB, keyHash);
  if (!recordResult.ok) {
    return recordResult;
  }
  if (recordResult.value === null) {
    return fail("invalid_token", 401);
  }
  return validateApiKeyRecord(request, recordResult.value, keyHash, method);
}

async function authenticateHmac(
  request: Request,
  env: AppEnv,
  rawBody: string,
): Promise<Result<AuthContext>> {
  const signature = request.headers.get("X-Signature-256");
  const timestampHeader = request.headers.get("X-Timestamp");

  if (signature === null || timestampHeader === null) {
    return fail("invalid_signature", 401);
  }

  if (!TIMESTAMP_PATTERN.test(timestampHeader)) {
    return fail("invalid_signature", 401);
  }

  const timestamp = Number.parseInt(timestampHeader, 10);
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (Math.abs(nowSeconds - timestamp) > HMAC_WINDOW_SECONDS) {
    return fail("timestamp_out_of_window", 408);
  }

  if (!env.MASTER_SECRET) {
    return fail("invalid_signature", 401);
  }

  const expected = await createHmacSignature(env.MASTER_SECRET, `${timestampHeader}.${rawBody}`);
  if (!timingSafeEqual(signature, expected)) {
    return fail("invalid_signature", 401);
  }

  const ipAddress = requestIp(request);
  return {
    ok: true,
    value: {
      method: "hmac",
      principal: `hmac:${ipAddress ?? "anonymous"}`,
      ipAddress,
    },
  };
}

async function enforceRequestRateLimit(
  env: AppEnv,
  auth: AuthContext,
): Promise<Result<null>> {
  const settings = await getSystemSettings(env.DB);
  const limit = auth.rateLimitOverride ?? settings.rate_limit.limit;
  const windowSeconds = settings.rate_limit.window_seconds;

  const rl = await checkRateLimit(env, auth.principal, limit, windowSeconds, true);
  if (!rl.allowed) {
    return fail("rate_limit_exceeded", 429);
  }

  return { ok: true, value: null };
}

export async function authenticateNotifyRequest(
  request: Request,
  env: AppEnv,
  rawBody: string,
  urlKey?: string,
): Promise<Result<AuthContext>> {
  let authResult: Result<AuthContext>;

  if (urlKey !== undefined) {
    if (urlKey.length === 0) {
      return fail("missing_authorization", 401);
    }
    authResult = await authenticateApiKey(request, env, urlKey, "url_key");
  } else {
    const authorization = request.headers.get("Authorization");
    if (authorization !== null) {
      const token = parseBearerToken(authorization);
      if (token === null) {
        return fail("invalid_authorization", 401);
      }
      authResult = await authenticateApiKey(request, env, token, "bearer");
    } else if (
      request.headers.has("X-Signature-256") ||
      request.headers.has("X-Timestamp")
    ) {
      authResult = await authenticateHmac(request, env, rawBody);
    } else {
      return fail("missing_authorization", 401);
    }
  }

  if (!authResult.ok) {
    return authResult;
  }

  const rlResult = await enforceRequestRateLimit(env, authResult.value);
  if (!rlResult.ok) {
    return rlResult;
  }

  return authResult;
}

export async function verifyAdminRequest(
  request: Request,
  env: AppEnv,
): Promise<Result<{ principal: "admin"; ipAddress?: string }>> {
  if (!env.MASTER_TOKEN || env.MASTER_TOKEN.length === 0) {
    return fail("admin_not_configured", 500);
  }

  const ipAddress = requestIp(request);
  const failBucket = `admin_fail:${ipAddress ?? "anonymous"}`;

  // Peek brute-force bucket first
  const peek = await checkRateLimit(
    env,
    failBucket,
    ADMIN_FAIL_LIMIT,
    ADMIN_FAIL_WINDOW_SECONDS,
    false,
  );
  if (!peek.allowed) {
    return fail("rate_limit_exceeded", 429);
  }

  const token = parseBearerToken(request.headers.get("Authorization"));
  if (token === null) {
    await checkRateLimit(env, failBucket, ADMIN_FAIL_LIMIT, ADMIN_FAIL_WINDOW_SECONDS, true);
    return fail("invalid_authorization", 401);
  }

  if (!timingSafeEqual(token, env.MASTER_TOKEN)) {
    await checkRateLimit(env, failBucket, ADMIN_FAIL_LIMIT, ADMIN_FAIL_WINDOW_SECONDS, true);
    return fail("invalid_master_token", 401);
  }

  return {
    ok: true,
    value: {
      principal: "admin",
      ipAddress,
    },
  };
}
