import type {
  AppEnv,
  AuthContext,
  BearerTokenRecord,
  RateLimitConfig,
  Result,
} from "./types";

const encoder = new TextEncoder();

interface RateLimitState {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitState>();

export const REQUEST_BODY_LIMIT_BYTES = 10 * 1024;
export const HMAC_WINDOW_SECONDS = 5 * 60;
export const DEFAULT_RATE_LIMIT_CONFIG: RateLimitConfig = {
  limit: 60,
  window_seconds: 60,
};

function fail<T>(error: string, code = 401): Result<T> {
  return { ok: false, error, code };
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeBearerRecord(value: unknown): BearerTokenRecord | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as {
    token_id?: unknown;
    token_hash?: unknown;
    channels?: unknown;
    ip_allowlist?: unknown;
  };

  if (typeof candidate.token_id !== "string" || candidate.token_id.length === 0) {
    return null;
  }

  if (typeof candidate.token_hash !== "string" || candidate.token_hash.length === 0) {
    return null;
  }

  if (!Array.isArray(candidate.channels) || !candidate.channels.every((entry) => typeof entry === "string")) {
    return null;
  }

  if (
    candidate.ip_allowlist !== undefined &&
    (!Array.isArray(candidate.ip_allowlist) ||
      !candidate.ip_allowlist.every((entry) => typeof entry === "string"))
  ) {
    return null;
  }

  return {
    token_id: candidate.token_id,
    token_hash: candidate.token_hash,
    channels: candidate.channels,
    ip_allowlist: candidate.ip_allowlist,
  };
}

function normalizeRateLimitConfig(value: unknown): RateLimitConfig | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as { limit?: unknown; window_seconds?: unknown };

  if (
    typeof candidate.limit !== "number" ||
    !Number.isInteger(candidate.limit) ||
    candidate.limit <= 0
  ) {
    return null;
  }

  if (
    typeof candidate.window_seconds !== "number" ||
    !Number.isInteger(candidate.window_seconds) ||
    candidate.window_seconds <= 0
  ) {
    return null;
  }

  return {
    limit: candidate.limit,
    window_seconds: candidate.window_seconds,
  };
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

function timingSafeEqual(provided: string, expected: string): boolean {
  const providedBytes = encoder.encode(provided);
  const expectedBytes = encoder.encode(expected);

  if (providedBytes.byteLength !== expectedBytes.byteLength) {
    return !crypto.subtle.timingSafeEqual(providedBytes, providedBytes);
  }

  return crypto.subtle.timingSafeEqual(providedBytes, expectedBytes);
}

function tokenLookupKey(tokenHash: string): string {
  return `token:${tokenHash}`;
}

function requestIp(request: Request): string | undefined {
  return request.headers.get("CF-Connecting-IP") ?? undefined;
}

function pruneRateLimitStore(now: number): void {
  if (rateLimitStore.size < 256) {
    return;
  }

  for (const [key, value] of rateLimitStore.entries()) {
    if (value.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  }
}

async function readBearerTokenRecord(
  env: AppEnv,
  tokenHash: string,
): Promise<Result<BearerTokenRecord>> {
  try {
    const value = await env.NOTIFY_KV.get(tokenLookupKey(tokenHash), "json");
    const record = normalizeBearerRecord(value);

    if (record === null) {
      return fail("invalid_token");
    }

    return {
      ok: true,
      value: record,
    };
  } catch {
    return fail("kv_read_failed", 500);
  }
}

async function authenticateBearerRequest(
  request: Request,
  env: AppEnv,
  token: string,
): Promise<Result<AuthContext>> {
  const tokenHash = await hashSha256Hex(token);
  const recordResult = await readBearerTokenRecord(env, tokenHash);

  if (!recordResult.ok) {
    return recordResult;
  }

  const record = recordResult.value;

  if (!timingSafeEqual(tokenHash, record.token_hash)) {
    return fail("invalid_token");
  }

  const ipAddress = requestIp(request);

  if (record.ip_allowlist !== undefined && record.ip_allowlist.length > 0) {
    if (ipAddress === undefined || !record.ip_allowlist.includes(ipAddress)) {
      return fail("ip_not_allowed", 403);
    }
  }

  return {
    ok: true,
    value: {
      method: "bearer",
      principal: `bearer:${record.token_id}`,
      tokenId: record.token_id,
      channels: [...new Set(record.channels)],
      ipAddress,
    },
  };
}

async function authenticateHmacRequest(
  request: Request,
  env: AppEnv,
  rawBody: string,
): Promise<Result<AuthContext>> {
  const signature = request.headers.get("X-Signature-256");
  const timestampHeader = request.headers.get("X-Timestamp");

  if (signature === null || timestampHeader === null) {
    return fail("invalid_signature");
  }

  const timestamp = Number.parseInt(timestampHeader, 10);

  if (!Number.isFinite(timestamp)) {
    return fail("invalid_signature");
  }

  const nowSeconds = Math.floor(Date.now() / 1000);

  if (Math.abs(nowSeconds - timestamp) > HMAC_WINDOW_SECONDS) {
    return fail("timestamp_out_of_window", 408);
  }

  const expected = await createHmacSignature(env.MASTER_SECRET, `${timestampHeader}.${rawBody}`);

  if (!timingSafeEqual(signature, expected)) {
    return fail("invalid_signature");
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

async function enforceRateLimit(
  env: AppEnv,
  principal: string,
): Promise<Result<null>> {
  const config = await loadRateLimitConfig(env);
  const now = Date.now();

  pruneRateLimitStore(now);

  const state = rateLimitStore.get(principal);

  if (state === undefined || state.resetAt <= now) {
    rateLimitStore.set(principal, {
      count: 1,
      resetAt: now + config.window_seconds * 1000,
    });

    return {
      ok: true,
      value: null,
    };
  }

  if (state.count >= config.limit) {
    return fail("rate_limit_exceeded", 429);
  }

  state.count += 1;
  rateLimitStore.set(principal, state);

  return {
    ok: true,
    value: null,
  };
}

export function resetRateLimitState(): void {
  rateLimitStore.clear();
}

export function bodySizeBytes(rawBody: string): number {
  return encoder.encode(rawBody).byteLength;
}

export async function hashSha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toHex(digest);
}

export async function createHmacSignature(
  secret: string,
  payload: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `sha256=${toHex(signature)}`;
}

export async function buildTokenStorageKey(token: string): Promise<string> {
  return tokenLookupKey(await hashSha256Hex(token));
}

export async function loadRateLimitConfig(env: AppEnv): Promise<RateLimitConfig> {
  try {
    const value = await env.NOTIFY_KV.get("config:rate_limit", "json");
    return normalizeRateLimitConfig(value) ?? DEFAULT_RATE_LIMIT_CONFIG;
  } catch {
    return DEFAULT_RATE_LIMIT_CONFIG;
  }
}

export async function authenticateRequest(
  request: Request,
  env: AppEnv,
  rawBody: string,
): Promise<Result<AuthContext>> {
  const authorization = request.headers.get("Authorization");

  if (authorization !== null) {
    const token = parseBearerToken(authorization);

    if (token === null) {
      return fail("invalid_authorization");
    }

    const authResult = await authenticateBearerRequest(request, env, token);

    if (!authResult.ok) {
      return authResult;
    }

    const rateLimitResult = await enforceRateLimit(env, authResult.value.principal);

    if (!rateLimitResult.ok) {
      return rateLimitResult;
    }

    return authResult;
  }

  if (
    request.headers.has("X-Signature-256") ||
    request.headers.has("X-Timestamp")
  ) {
    const authResult = await authenticateHmacRequest(request, env, rawBody);

    if (!authResult.ok) {
      return authResult;
    }

    const rateLimitResult = await enforceRateLimit(env, authResult.value.principal);

    if (!rateLimitResult.ok) {
      return rateLimitResult;
    }

    return authResult;
  }

  return fail("missing_authorization");
}

export function verifyAdminRequest(
  request: Request,
  env: AppEnv,
): Result<AuthContext> {
  const token = parseBearerToken(request.headers.get("Authorization"));

  if (token === null) {
    return fail("invalid_authorization");
  }

  const expected = env.MASTER_TOKEN ?? env.MASTER_SECRET;

  if (!timingSafeEqual(token, expected)) {
    return fail("invalid_master_token");
  }

  return {
    ok: true,
    value: {
      method: "bearer",
      principal: "admin",
    },
  };
}
