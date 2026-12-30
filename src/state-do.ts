import { sendViaProvider } from "./providers/registry";
import { ensureDatabaseSchema } from "./schema";
import { insertDelivery } from "./store";
import type {
  AppEnv,
  AuthMethod,
  NormalizedNotifyPayload,
  NotifyLevel,
  ProviderType,
  TargetConfig,
  TargetRecord,
} from "./types";

export interface RateLimitCheckRequest {
  bucketKey: string;
  limit: number;
  windowSeconds: number;
  consume?: boolean;
}

export interface RateLimitCheckResponse {
  allowed: boolean;
  count: number;
  remaining: number;
  resetAt: number;
}

export interface DedupCheckRequest {
  dedupId: string;
  dedupKey: string;
  targetSlug: string;
  provider: ProviderType;
  targetConfig: TargetConfig;
  project?: string;
  level: NotifyLevel;
  windowSeconds: number;
  emitSummary: boolean;
}

export interface DedupCheckResponse {
  deduplicated: boolean;
  suppressedCount: number;
}

export interface RetryEnqueueRequest {
  requestId: string;
  project?: string;
  targetSlug: string;
  provider: ProviderType;
  targetConfig: TargetConfig;
  payload: NormalizedNotifyPayload;
  silent: boolean;
  authMethod: AuthMethod;
  keyId?: string;
  delaysSeconds: number[];
}

interface RateBucketRow {
  bucket_key: string;
  count: number;
  reset_at: number;
}

interface DedupWindowRow {
  dedup_id: string;
  dedup_key: string;
  target_slug: string;
  provider: string;
  target_config_json: string;
  project: string | null;
  level: string;
  count: number;
  window_seconds: number;
  emit_summary: number;
  expires_at: number;
}

interface RetryJobRow {
  job_id: string;
  request_id: string;
  project: string | null;
  target_slug: string;
  provider: string;
  target_config_json: string;
  payload_json: string;
  silent: number;
  auth_method: string;
  key_id: string | null;
  attempt: number;
  delays_json: string;
  next_run_at: number;
}

function buildShellTarget(
  slug: string,
  provider: ProviderType,
  config: TargetConfig,
): TargetRecord {
  return {
    id: slug,
    slug,
    name: slug,
    provider,
    config,
    allowed_levels: ["debug", "info", "success", "warning", "error", "critical"],
    silent_levels: [],
    default_dedup_ttl: 0,
    is_default: false,
    enabled: true,
    created_at: 0,
    updated_at: 0,
  };
}

export class NotifyStateDO implements DurableObject {
  private readonly state: DurableObjectState;
  private readonly env: AppEnv;
  private schemaReady = false;

  constructor(state: DurableObjectState, env: AppEnv) {
    this.state = state;
    this.env = env;
    void this.state.blockConcurrencyWhile(async () => {
      this.ensureSchema();
    });
  }

  private ensureSchema(): void {
    if (this.schemaReady) {
      return;
    }

    this.state.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS rate_buckets (
        bucket_key TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        reset_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dedup_windows (
        dedup_id TEXT PRIMARY KEY,
        dedup_key TEXT NOT NULL,
        target_slug TEXT NOT NULL,
        provider TEXT NOT NULL,
        target_config_json TEXT NOT NULL,
        project TEXT,
        level TEXT NOT NULL,
        count INTEGER NOT NULL,
        window_seconds INTEGER NOT NULL,
        emit_summary INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS retry_jobs (
        job_id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL,
        project TEXT,
        target_slug TEXT NOT NULL,
        provider TEXT NOT NULL,
        target_config_json TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        silent INTEGER NOT NULL,
        auth_method TEXT NOT NULL,
        key_id TEXT,
        attempt INTEGER NOT NULL,
        delays_json TEXT NOT NULL,
        next_run_at INTEGER NOT NULL
      );
    `);

    this.schemaReady = true;
  }

  private async scheduleNextAlarm(): Promise<void> {
    const nextRetryRows = this.state.storage.sql
      .exec<{ next_ts: number | null }>("SELECT MIN(next_run_at) AS next_ts FROM retry_jobs")
      .toArray();
    const nextDedupRows = this.state.storage.sql
      .exec<{ next_ts: number | null }>(
        "SELECT MIN(expires_at) AS next_ts FROM dedup_windows WHERE emit_summary = 1 AND count > 1",
      )
      .toArray();

    const candidates: number[] = [];
    const retryTs = nextRetryRows[0]?.next_ts;
    const dedupTs = nextDedupRows[0]?.next_ts;
    if (typeof retryTs === "number") {
      candidates.push(retryTs);
    }
    if (typeof dedupTs === "number") {
      candidates.push(dedupTs);
    }

    if (candidates.length === 0) {
      await this.state.storage.deleteAlarm();
      return;
    }

    const earliest = Math.min(...candidates);
    await this.state.storage.setAlarm(earliest);
  }

  private handleRateLimitCheck(body: RateLimitCheckRequest): RateLimitCheckResponse {
    const now = Date.now();
    const consume = body.consume ?? true;

    this.state.storage.sql.exec("DELETE FROM rate_buckets WHERE reset_at <= ?", now);

    const rows = this.state.storage.sql
      .exec<RateBucketRow>(
        "SELECT bucket_key, count, reset_at FROM rate_buckets WHERE bucket_key = ?",
        body.bucketKey,
      )
      .toArray();

    const existing = rows[0];

    if (!existing) {
      const resetAt = now + body.windowSeconds * 1000;
      if (consume) {
        this.state.storage.sql.exec(
          "INSERT INTO rate_buckets (bucket_key, count, reset_at) VALUES (?, 1, ?)",
          body.bucketKey,
          resetAt,
        );
        return {
          allowed: true,
          count: 1,
          remaining: Math.max(0, body.limit - 1),
          resetAt,
        };
      }
      return {
        allowed: true,
        count: 0,
        remaining: body.limit,
        resetAt,
      };
    }

    if (existing.count >= body.limit) {
      return {
        allowed: false,
        count: existing.count,
        remaining: 0,
        resetAt: existing.reset_at,
      };
    }

    if (!consume) {
      return {
        allowed: true,
        count: existing.count,
        remaining: Math.max(0, body.limit - existing.count),
        resetAt: existing.reset_at,
      };
    }

    const nextCount = existing.count + 1;
    this.state.storage.sql.exec(
      "UPDATE rate_buckets SET count = ? WHERE bucket_key = ?",
      nextCount,
      body.bucketKey,
    );

    return {
      allowed: true,
      count: nextCount,
      remaining: Math.max(0, body.limit - nextCount),
      resetAt: existing.reset_at,
    };
  }

  private async emitDedupSummary(row: DedupWindowRow): Promise<void> {
    if (row.emit_summary !== 1 || row.count <= 1) {
      return;
    }
    const startedAt = Date.now();
    const targetConfig = JSON.parse(row.target_config_json) as TargetConfig;
    const target = buildShellTarget(row.target_slug, row.provider as ProviderType, targetConfig);
    const suppressed = row.count - 1;
    const summaryPayload: NormalizedNotifyPayload = {
      project: row.project ?? undefined,
      level: row.level as NotifyLevel,
      title: "告警折叠汇总",
      message: `在过去 ${row.window_seconds} 秒内，同类告警（dedup_key: ${row.dedup_key}）共触发 ${row.count} 次，已自动抑制 ${suppressed} 次重复推送。`,
      tags: ["dedup-summary"],
      metadata: {
        dedup_key: row.dedup_key,
        total_hits: row.count,
        suppressed,
      },
    };

    const res = await sendViaProvider({
      target,
      payload: summaryPayload,
      silent: true,
      env: this.env,
    });

    await insertDelivery(this.env.DB, {
      request_id: crypto.randomUUID(),
      project: row.project ?? undefined,
      target_slug: row.target_slug,
      provider: target.provider,
      level: summaryPayload.level,
      auth_method: "do_alarm",
      outcome: res.ok ? "sent" : "failed",
      status_code: res.statusCode,
      external_message_id: res.externalMessageId,
      fallback_plain: res.fallbackPlain,
      error_code: res.errorCode,
      duration_ms: Date.now() - startedAt,
    });
  }

  private async handleDedupCheck(body: DedupCheckRequest): Promise<DedupCheckResponse> {
    const now = Date.now();

    // Prune expired single-hit or non-summary windows to prevent unbounded SQLite growth
    this.state.storage.sql.exec(
      "DELETE FROM dedup_windows WHERE expires_at <= ? AND (emit_summary = 0 OR count <= 1)",
      now,
    );

    const rows = this.state.storage.sql
      .exec<DedupWindowRow>("SELECT * FROM dedup_windows WHERE dedup_id = ?", body.dedupId)
      .toArray();

    const existing = rows[0];

    if (!existing || existing.expires_at <= now) {
      // Flush pending fold summary before overwriting an expired suppressed window
      if (existing && existing.expires_at <= now && existing.emit_summary === 1 && existing.count > 1) {
        this.state.storage.sql.exec("DELETE FROM dedup_windows WHERE dedup_id = ?", existing.dedup_id);
        await this.emitDedupSummary(existing);
      }

      const expiresAt = now + body.windowSeconds * 1000;
      this.state.storage.sql.exec(
        `INSERT OR REPLACE INTO dedup_windows (
          dedup_id, dedup_key, target_slug, provider, target_config_json,
          project, level, count, window_seconds, emit_summary, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        body.dedupId,
        body.dedupKey,
        body.targetSlug,
        body.provider,
        JSON.stringify(body.targetConfig),
        body.project ?? null,
        body.level,
        body.windowSeconds,
        body.emitSummary ? 1 : 0,
        expiresAt,
      );
      return { deduplicated: false, suppressedCount: 0 };
    }

    const nextCount = existing.count + 1;
    this.state.storage.sql.exec(
      "UPDATE dedup_windows SET count = ? WHERE dedup_id = ?",
      nextCount,
      body.dedupId,
    );

    if (existing.emit_summary === 1) {
      await this.scheduleNextAlarm();
    }

    return { deduplicated: true, suppressedCount: nextCount - 1 };
  }

  private async handleRetryEnqueue(
    body: RetryEnqueueRequest,
  ): Promise<{ queued: boolean; jobId: string }> {
    const now = Date.now();
    const firstDelay = body.delaysSeconds[0] ?? 10;
    const jobId = `job_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

    this.state.storage.sql.exec(
      `INSERT INTO retry_jobs (
        job_id, request_id, project, target_slug, provider, target_config_json,
        payload_json, silent, auth_method, key_id, attempt, delays_json, next_run_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      jobId,
      body.requestId,
      body.project ?? null,
      body.targetSlug,
      body.provider,
      JSON.stringify(body.targetConfig),
      JSON.stringify(body.payload),
      body.silent ? 1 : 0,
      body.authMethod,
      body.keyId ?? null,
      JSON.stringify(body.delaysSeconds),
      now + firstDelay * 1000,
    );

    await this.scheduleNextAlarm();
    return { queued: true, jobId };
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/rate-limit/check") {
      const body = (await request.json()) as RateLimitCheckRequest;
      return Response.json(this.handleRateLimitCheck(body));
    }

    if (request.method === "POST" && url.pathname === "/rate-limit/reset") {
      const body = (await request.json()) as { bucketKey: string };
      this.state.storage.sql.exec("DELETE FROM rate_buckets WHERE bucket_key = ?", body.bucketKey);
      return Response.json({ reset: true });
    }

    if (request.method === "POST" && url.pathname === "/dedup/check") {
      const body = (await request.json()) as DedupCheckRequest;
      return Response.json(await this.handleDedupCheck(body));
    }

    if (request.method === "POST" && url.pathname === "/retry/enqueue") {
      const body = (await request.json()) as RetryEnqueueRequest;
      return Response.json(await this.handleRetryEnqueue(body));
    }

    return new Response("Not Found", { status: 404 });
  }

  async alarm(): Promise<void> {
    this.ensureSchema();
    try {
      await ensureDatabaseSchema(this.env.DB);
    } catch {
      // Proceed even if D1 bootstrap temporarily fails; delivery still attempts
    }
    const now = Date.now();

    // 1. Process due retry jobs
    const dueJobs = this.state.storage.sql
      .exec<RetryJobRow>(
        "SELECT * FROM retry_jobs WHERE next_run_at <= ? ORDER BY next_run_at ASC",
        now,
      )
      .toArray();

    for (const job of dueJobs) {
      const startedAt = Date.now();
      const attempt = job.attempt + 1;
      const delays = JSON.parse(job.delays_json) as number[];
      const targetConfig = JSON.parse(job.target_config_json) as TargetConfig;
      const payload = JSON.parse(job.payload_json) as NormalizedNotifyPayload;
      const target = buildShellTarget(job.target_slug, job.provider as ProviderType, targetConfig);

      const res = await sendViaProvider({
        target,
        payload,
        silent: job.silent === 1,
        env: this.env,
      });

      const durationMs = Date.now() - startedAt;

      if (res.ok) {
        this.state.storage.sql.exec("DELETE FROM retry_jobs WHERE job_id = ?", job.job_id);
        await insertDelivery(this.env.DB, {
          request_id: job.request_id,
          project: job.project ?? undefined,
          target_slug: job.target_slug,
          provider: target.provider,
          level: payload.level,
          auth_method: "do_alarm",
          key_id: job.key_id ?? undefined,
          outcome: "sent",
          status_code: 200,
          external_message_id: res.externalMessageId,
          fallback_plain: res.fallbackPlain,
          retry_count: attempt,
          duration_ms: durationMs,
        });
      } else if (res.retryable && attempt < delays.length) {
        const nextDelaySec = res.retryAfterSeconds ?? delays[attempt] ?? 60;
        this.state.storage.sql.exec(
          "UPDATE retry_jobs SET attempt = ?, next_run_at = ? WHERE job_id = ?",
          attempt,
          Date.now() + nextDelaySec * 1000,
          job.job_id,
        );
      } else {
        this.state.storage.sql.exec("DELETE FROM retry_jobs WHERE job_id = ?", job.job_id);
        await insertDelivery(this.env.DB, {
          request_id: job.request_id,
          project: job.project ?? undefined,
          target_slug: job.target_slug,
          provider: target.provider,
          level: payload.level,
          auth_method: "do_alarm",
          key_id: job.key_id ?? undefined,
          outcome: "failed",
          status_code: res.statusCode,
          retry_count: attempt,
          error_code: res.errorCode,
          duration_ms: durationMs,
        });
      }
    }

    // 2. Emit fold summaries for expired dedup windows
    const expiredDedup = this.state.storage.sql
      .exec<DedupWindowRow>("SELECT * FROM dedup_windows WHERE expires_at <= ?", now)
      .toArray();

    for (const row of expiredDedup) {
      this.state.storage.sql.exec("DELETE FROM dedup_windows WHERE dedup_id = ?", row.dedup_id);
      await this.emitDedupSummary(row);
    }

    await this.scheduleNextAlarm();
  }
}

function getShardStub(env: AppEnv, shardName: string): DurableObjectStub {
  const id = env.NOTIFY_STATE.idFromName(shardName);
  return env.NOTIFY_STATE.get(id);
}

export async function checkRateLimit(
  env: AppEnv,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  consume = true,
): Promise<RateLimitCheckResponse> {
  try {
    const stub = getShardStub(env, `rl:${bucketKey}`);
    const response = await stub.fetch("https://state.internal/rate-limit/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bucketKey, limit, windowSeconds, consume }),
    });
    return (await response.json()) as RateLimitCheckResponse;
  } catch {
    // Fail open on transient DO error so legitimate traffic isn't permanently blocked
    return {
      allowed: true,
      count: 0,
      remaining: limit,
      resetAt: Date.now() + windowSeconds * 1000,
    };
  }
}

export async function resetRateLimit(env: AppEnv, bucketKey: string): Promise<void> {
  try {
    const stub = getShardStub(env, `rl:${bucketKey}`);
    await stub.fetch("https://state.internal/rate-limit/reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bucketKey }),
    });
  } catch {
    // Best-effort reset
  }
}

export async function checkDedupWindow(
  env: AppEnv,
  input: DedupCheckRequest,
): Promise<DedupCheckResponse> {
  try {
    const stub = getShardStub(env, `target:${input.targetSlug}`);
    const response = await stub.fetch("https://state.internal/dedup/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    return (await response.json()) as DedupCheckResponse;
  } catch {
    return { deduplicated: false, suppressedCount: 0 };
  }
}

export async function enqueueRetryJob(
  env: AppEnv,
  input: RetryEnqueueRequest,
): Promise<boolean> {
  try {
    const stub = getShardStub(env, `target:${input.targetSlug}`);
    const response = await stub.fetch("https://state.internal/retry/enqueue", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    return response.ok;
  } catch {
    return false;
  }
}
