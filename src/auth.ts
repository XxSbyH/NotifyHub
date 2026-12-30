import { checkRateLimit, resetRateLimit } from "./state-do";
import { getAdminSessionByHash, getApiKeyByHash, getSystemSettings } from "./store";
import type { ApiKeyRecord, AppEnv, AuthContext, Result } from "./types";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const REQUEST_BODY_LIMIT_BYTES = 10 * 1024;
export const HMAC_WINDOW_SECONDS = 5 * 60;
export const ADMIN_SESSION_COOKIE = "nh_session";
export const ADMIN_CSRF_HEADER = "x-notifyhub-csrf";
export const SESSION_TTL_REMEMBER_SECONDS = 7 * 24 * 3600;
export const SESSION_TTL_SHORT_SECONDS = 12 * 3600;

const ADMIN_FAIL_LIMIT = 20;
const ADMIN_FAIL_WINDOW_SECONDS = 5 * 60;
export const LOGIN_IP_FAIL_LIMIT = 5;
export const LOGIN_GLOBAL_FAIL_LIMIT = 15;
export const LOGIN_FAIL_WINDOW_SECONDS = 15 * 60;

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_BYTES = 32;
// Fixed valid dummy hash for constant-time rejection when username doesn't exist
const DUMMY_PASSWORD_HASH =
  "pbkdf2_sha256$100000$00112233445566778899aabbccddeeff$0000000000000000000000000000000000000000000000000000000000000000";

const TIMESTAMP_PATTERN = /^\d{9,12}$/;

function fail<T>(error: string, code = 401): Result<T> {
  return { ok: false, error, code };
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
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

export async function generateSessionMaterial(): Promise<{
  token: string;
  hash: string;
}> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const token = `nhs_${toHex(randomBytes)}`;
  const hash = await hashSha256Hex(token);
  return { token, hash };
}

async function derivePbkdf2Hex(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    PBKDF2_HASH_BYTES * 8,
  );
  return toHex(derived);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const derivedHex = await derivePbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${derivedHex}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") {
    return false;
  }
  const iterations = Number.parseInt(parts[1], 10);
  const salt = fromHex(parts[2]);
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 100_000 || salt === null) {
    return false;
  }
  const actualHex = await derivePbkdf2Hex(password, salt, iterations);
  return timingSafeEqual(actualHex, expectedHex);
}

export async function runDummyPasswordCheck(password: string): Promise<void> {
  await verifyPassword(password, DUMMY_PASSWORD_HASH);
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIdx = pair.indexOf("=");
    if (eqIdx === -1) {
      continue;
    }
    const key = pair.slice(0, eqIdx).trim();
    if (key === name) {
      const value = pair.slice(eqIdx + 1).trim();
      return value.length > 0 ? value : null;
    }
  }
  return null;
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds: number,
  isHttps: boolean,
): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookie(isHttps: boolean): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    "Max-Age=0",
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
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

export function requestIp(request: Request): string | undefined {
  return request.headers.get("CF-Connecting-IP") ?? undefined;
}

export interface LoginBruteForceStatus {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
}

export async function checkLoginBruteForce(
  env: AppEnv,
  ipAddress?: string,
): Promise<LoginBruteForceStatus> {
  const ipKey = `login_fail_ip:${ipAddress ?? "anonymous"}`;
  const [ipPeek, globalPeek] = await Promise.all([
    checkRateLimit(env, ipKey, LOGIN_IP_FAIL_LIMIT, LOGIN_FAIL_WINDOW_SECONDS, false),
    checkRateLimit(
      env,
      "login_fail_global",
      LOGIN_GLOBAL_FAIL_LIMIT,
      LOGIN_FAIL_WINDOW_SECONDS,
      false,
    ),
  ]);

  const now = Date.now();
  if (!ipPeek.allowed || !globalPeek.allowed) {
    const blockedReset = !ipPeek.allowed ? ipPeek.resetAt : globalPeek.resetAt;
    const retryAfterSeconds = Math.max(1, Math.ceil((blockedReset - now) / 1000));
    return {
      allowed: false,
      remainingAttempts: 0,
      retryAfterSeconds,
    };
  }

  return {
    allowed: true,
    remainingAttempts: Math.min(ipPeek.remaining, globalPeek.remaining),
    retryAfterSeconds: 0,
  };
}

export async function recordLoginFailure(
  env: AppEnv,
  ipAddress?: string,
): Promise<LoginBruteForceStatus> {
  const ipKey = `login_fail_ip:${ipAddress ?? "anonymous"}`;
  const [ipRes, globalRes] = await Promise.all([
    checkRateLimit(env, ipKey, LOGIN_IP_FAIL_LIMIT, LOGIN_FAIL_WINDOW_SECONDS, true),
    checkRateLimit(
      env,
      "login_fail_global",
      LOGIN_GLOBAL_FAIL_LIMIT,
      LOGIN_FAIL_WINDOW_SECONDS,
      true,
    ),
  ]);

  const remaining = Math.min(ipRes.remaining, globalRes.remaining);
  const now = Date.now();
  const resetAt = ipRes.remaining <= globalRes.remaining ? ipRes.resetAt : globalRes.resetAt;
  return {
    allowed: remaining > 0,
    remainingAttempts: remaining,
    retryAfterSeconds: remaining <= 0 ? Math.max(1, Math.ceil((resetAt - now) / 1000)) : 0,
  };
}

export async function clearLoginFailures(env: AppEnv, ipAddress?: string): Promise<void> {
  const ipKey = `login_fail_ip:${ipAddress ?? "anonymous"}`;
  await resetRateLimit(env, ipKey);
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

export interface AdminAuthResult {
  principal: "admin";
  authType: "master_token" | "session";
  username?: string;
  sessionId?: string;
  ipAddress?: string;
}

export async function verifyAdminSessionCookie(
  request: Request,
  env: AppEnv,
  requireCsrf: boolean,
): Promise<Result<AdminAuthResult>> {
  const sessionToken = parseCookieValue(request.headers.get("Cookie"), ADMIN_SESSION_COOKIE);
  if (sessionToken === null) {
    return fail("invalid_authorization", 401);
  }

  if (requireCsrf && request.headers.get(ADMIN_CSRF_HEADER) !== "1") {
    return fail("csrf_header_required", 403);
  }

  const tokenHash = await hashSha256Hex(sessionToken);
  const sessionRes = await getAdminSessionByHash(env.DB, tokenHash);
  if (!sessionRes.ok) {
    return sessionRes;
  }
  const session = sessionRes.value;
  if (session === null || !timingSafeEqual(tokenHash, session.token_hash)) {
    return fail("session_expired", 401);
  }

  return {
    ok: true,
    value: {
      principal: "admin",
      authType: "session",
      username: session.username,
      sessionId: session.id,
      ipAddress: requestIp(request),
    },
  };
}

export async function verifyAdminRequest(
  request: Request,
  env: AppEnv,
): Promise<Result<AdminAuthResult>> {
  const ipAddress = requestIp(request);
  const authHeader = request.headers.get("Authorization");

  // 1. Programmatic Bearer MASTER_TOKEN mode (for CI/scripts & legacy compatibility)
  if (authHeader !== null) {
    if (!env.MASTER_TOKEN || env.MASTER_TOKEN.length === 0) {
      return fail("admin_not_configured", 500);
    }

    const failBucket = `admin_fail:${ipAddress ?? "anonymous"}`;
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

    const token = parseBearerToken(authHeader);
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
        authType: "master_token",
        ipAddress,
      },
    };
  }

  // 2. Browser HttpOnly Session Cookie mode (with CSRF protection on mutating methods)
  const isMutating = request.method !== "GET" && request.method !== "HEAD";
  const cookieRes = await verifyAdminSessionCookie(request, env, isMutating);
  if (cookieRes.ok) {
    return cookieRes;
  }

  if (cookieRes.code === 403) {
    return cookieRes;
  }

  if (!env.MASTER_TOKEN || env.MASTER_TOKEN.length === 0) {
    return fail("admin_not_configured", 500);
  }

  return fail("invalid_authorization", 401);
}
