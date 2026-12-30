/**
 * NotifyHub 零依赖 TypeScript / JavaScript 客户端
 * 兼容 Node.js 18+、Bun、Deno、Cloudflare Workers（仅依赖标准 fetch 与 Web Crypto）。
 */

export type NotifyLevel = "debug" | "info" | "success" | "warning" | "error" | "critical";

export type MetadataValue = string | number | boolean;

export interface NotifyHubOptions {
  baseUrl: string;
  token?: string;
  hmacSecret?: string;
  defaultProject?: string;
  defaultTarget?: string;
  timeoutMs?: number;
  throwOnError?: boolean;
}

export interface NotifyRequest {
  message?: string;
  title?: string;
  level?: NotifyLevel;
  project?: string;
  target?: string;
  tags?: string[];
  metadata?: Record<string, MetadataValue>;
  silent?: boolean;
  dedup_key?: string;
  dedup_ttl?: number;
  link?: { text: string; url: string };
  template?: string;
  vars?: Record<string, MetadataValue>;
}

export interface NotifyResponse {
  ok: boolean;
  message_id?: number | string;
  filtered?: boolean;
  deduplicated?: boolean;
  queued_for_retry?: boolean;
  error?: string;
  code?: number;
}

async function signHmacSha256(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  const hex = [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `sha256=${hex}`;
}

export class NotifyHubClient {
  private readonly endpoint: string;
  private readonly token?: string;
  private readonly hmacSecret?: string;
  private readonly defaultProject?: string;
  private readonly defaultTarget?: string;
  private readonly timeoutMs: number;
  private readonly throwOnError: boolean;

  constructor(options: NotifyHubOptions) {
    const cleaned = options.baseUrl.replace(/\/+$/, "");
    this.endpoint =
      cleaned.endsWith("/v1/notify") || cleaned.endsWith("/notify")
        ? cleaned
        : `${cleaned}/v1/notify`;
    this.token = options.token;
    this.hmacSecret = options.hmacSecret;
    this.defaultProject = options.defaultProject;
    this.defaultTarget = options.defaultTarget;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.throwOnError = options.throwOnError ?? false;
  }

  /**
   * 从单行 DSN 初始化：
   * https://nh_your_key@notice.example.com/v1/notify?project=my-app&target=default
   */
  static fromDsn(
    dsn: string,
    overrides: Partial<Pick<NotifyHubOptions, "timeoutMs" | "throwOnError">> = {},
  ): NotifyHubClient {
    const parsed = new URL(dsn);
    const token = parsed.username ? decodeURIComponent(parsed.username) : undefined;
    const baseUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname || "/v1/notify"}`;
    return new NotifyHubClient({
      baseUrl,
      token,
      defaultProject: parsed.searchParams.get("project") ?? undefined,
      defaultTarget: parsed.searchParams.get("target") ?? undefined,
      ...overrides,
    });
  }

  async notify(input: NotifyRequest): Promise<NotifyResponse | null> {
    const bodyObj: Record<string, unknown> = {
      ...input,
    };
    if (input.level !== undefined) {
      bodyObj.level = input.level;
    } else if (!input.template) {
      bodyObj.level = "info";
    }
    if (!bodyObj.project && this.defaultProject) {
      bodyObj.project = this.defaultProject;
    }
    if (!bodyObj.target && this.defaultTarget) {
      bodyObj.target = this.defaultTarget;
    }

    const rawBody = JSON.stringify(bodyObj);
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=UTF-8",
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    } else if (this.hmacSecret) {
      const ts = String(Math.floor(Date.now() / 1000));
      headers["X-Timestamp"] = ts;
      headers["X-Signature-256"] = await signHmacSha256(this.hmacSecret, `${ts}.${rawBody}`);
    } else if (this.throwOnError) {
      throw new Error("NotifyHubClient requires either token or hmacSecret");
    } else {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(this.endpoint, {
        method: "POST",
        headers,
        body: rawBody,
        signal: controller.signal,
      });
      const data = (await res.json()) as NotifyResponse;
      if (!res.ok && this.throwOnError) {
        throw new Error(`NotifyHub HTTP ${res.status}: ${data.error ?? "unknown_error"}`);
      }
      return data;
    } catch (err) {
      if (this.throwOnError) {
        throw err;
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  debug(message: string, extra: Omit<NotifyRequest, "message" | "level"> = {}): Promise<NotifyResponse | null> {
    return this.notify({ ...extra, message, level: "debug" });
  }

  info(message: string, extra: Omit<NotifyRequest, "message" | "level"> = {}): Promise<NotifyResponse | null> {
    return this.notify({ ...extra, message, level: "info" });
  }

  success(message: string, extra: Omit<NotifyRequest, "message" | "level"> = {}): Promise<NotifyResponse | null> {
    return this.notify({ ...extra, message, level: "success" });
  }

  warning(message: string, extra: Omit<NotifyRequest, "message" | "level"> = {}): Promise<NotifyResponse | null> {
    return this.notify({ ...extra, message, level: "warning" });
  }

  error(message: string, extra: Omit<NotifyRequest, "message" | "level"> = {}): Promise<NotifyResponse | null> {
    return this.notify({ ...extra, message, level: "error" });
  }

  critical(message: string, extra: Omit<NotifyRequest, "message" | "level"> = {}): Promise<NotifyResponse | null> {
    return this.notify({ ...extra, message, level: "critical" });
  }
}
