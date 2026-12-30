import { APP_VERSION } from "../version";
import type { Result, WebhookTargetConfig } from "../types";
import type { NotificationProvider, ProviderSendInput, ProviderSendResult } from "./types";

const encoder = new TextEncoder();

const FORBIDDEN_CUSTOM_HEADERS = new Set([
  "host",
  "content-length",
  "content-type",
  "x-notifyhub-signature-256",
  "x-notifyhub-timestamp",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBlockedIpv4Octets(a: number, b: number, c: number, _d: number): boolean {
  if (a === 0 || a === 10 || a === 127) {
    return true;
  }
  // CGNAT 100.64.0.0/10
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  // Link-local / Cloud metadata 169.254.0.0/16
  if (a === 169 && b === 254) {
    return true;
  }
  // RFC1918 172.16.0.0/12
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  // IETF protocol / TEST-NET-1 / RFC1918 192.x
  if (a === 192 && b === 0 && (c === 0 || c === 2)) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  // Benchmarking 198.18.0.0/15 & TEST-NET-2 198.51.100.0/24
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) {
    return true;
  }
  // TEST-NET-3 203.0.113.0/24
  if (a === 203 && b === 0 && c === 113) {
    return true;
  }
  // Multicast & Reserved 224.0.0.0/4+
  if (a >= 224) {
    return true;
  }
  return false;
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) {
    return null;
  }
  const octets = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
  ] as [number, number, number, number];
  if (octets.some((n) => n < 0 || n > 255)) {
    return null;
  }
  return octets;
}

function expandIpv6(raw: string): number[] | null {
  // Strip optional zone ID
  const addr = raw.split("%")[0];
  let working = addr;

  // Handle embedded dotted IPv4 suffix (e.g., ::ffff:127.0.0.1)
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.includes(".")) {
    const ipv4Tail = parseIpv4(working.slice(lastColon + 1));
    if (!ipv4Tail) {
      return null;
    }
    const hi = ((ipv4Tail[0] << 8) | ipv4Tail[1]).toString(16);
    const lo = ((ipv4Tail[2] << 8) | ipv4Tail[3]).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) {
    return null;
  }

  const parseGroups = (part: string): number[] | null => {
    if (part.length === 0) {
      return [];
    }
    const tokens = part.split(":");
    const nums: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(token)) {
        return null;
      }
      nums.push(Number.parseInt(token, 16));
    }
    return nums;
  };

  if (halves.length === 1) {
    const groups = parseGroups(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseGroups(halves[0]);
  const right = parseGroups(halves[1]);
  if (!left || !right) {
    return null;
  }
  const missing = 8 - left.length - right.length;
  if (missing < 0) {
    return null;
  }
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(addr: string): boolean {
  const h = expandIpv6(addr);
  if (h === null) {
    return true;
  }

  const allZeroPrefix5 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;

  // Unspecified :: and Loopback ::1
  if (allZeroPrefix5 && h[5] === 0 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) {
    return true;
  }

  // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
  if (allZeroPrefix5 && (h[5] === 0xffff || h[5] === 0)) {
    const a = (h[6] >> 8) & 0xff;
    const b = h[6] & 0xff;
    const c = (h[7] >> 8) & 0xff;
    const d = h[7] & 0xff;
    return isBlockedIpv4Octets(a, b, c, d);
  }

  // NAT64 well-known prefix 64:ff9b::/96
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    const a = (h[6] >> 8) & 0xff;
    const b = h[6] & 0xff;
    const c = (h[7] >> 8) & 0xff;
    const d = h[7] & 0xff;
    return isBlockedIpv4Octets(a, b, c, d);
  }

  // Unique Local fc00::/7 (fc00..fdff)
  if ((h[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // Link-Local fe80::/10 (fe80..febf)
  if ((h[0] & 0xffc0) === 0xfe80) {
    return true;
  }

  // Multicast ff00::/8
  if ((h[0] & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const unbracketed = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const normalized = unbracketed.replace(/\.+$/, "");

  if (normalized.length === 0) {
    return true;
  }

  // IPv6 literal
  if (normalized.includes(":")) {
    return isBlockedIpv6(normalized);
  }

  // IPv4 literal
  const ipv4 = parseIpv4(normalized);
  if (ipv4 !== null) {
    return isBlockedIpv4Octets(ipv4[0], ipv4[1], ipv4[2], ipv4[3]);
  }

  // Domain names
  if (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    normalized.endsWith(".arpa")
  ) {
    return true;
  }

  return false;
}

function validateWebhookUrl(rawUrl: string): Result<string> {
  if (rawUrl.trim().length === 0 || rawUrl.length > 2048) {
    return { ok: false, error: "invalid_webhook_url", code: 400 };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "invalid_webhook_url", code: 400 };
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    return { ok: false, error: "invalid_webhook_url", code: 400 };
  }

  if (isBlockedHostname(parsedUrl.hostname)) {
    return { ok: false, error: "webhook_url_blocked", code: 400 };
  }

  return { ok: true, value: parsedUrl.toString() };
}

async function signWebhookPayload(secret: string, payload: string): Promise<string> {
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

export const webhookProvider: NotificationProvider = {
  type: "webhook",

  validateConfig(config: unknown): Result<WebhookTargetConfig> {
    if (!isRecord(config)) {
      return { ok: false, error: "invalid_target_config", code: 400 };
    }

    const { url, method, headers, secret } = config;
    if (typeof url !== "string") {
      return { ok: false, error: "invalid_webhook_url", code: 400 };
    }

    const urlRes = validateWebhookUrl(url);
    if (!urlRes.ok) {
      return urlRes;
    }

    if (method !== undefined && method !== "POST" && method !== "PUT") {
      return { ok: false, error: "invalid_webhook_method", code: 400 };
    }

    let normalizedHeaders: Record<string, string> | undefined;
    if (headers !== undefined) {
      if (!isRecord(headers)) {
        return { ok: false, error: "invalid_webhook_headers", code: 400 };
      }
      normalizedHeaders = {};
      for (const [k, v] of Object.entries(headers)) {
        if (typeof v !== "string" || k.trim().length === 0 || k.length > 100 || v.length > 1024) {
          return { ok: false, error: "invalid_webhook_headers", code: 400 };
        }
        if (FORBIDDEN_CUSTOM_HEADERS.has(k.toLowerCase())) {
          continue;
        }
        normalizedHeaders[k] = v;
      }
    }

    if (secret !== undefined && (typeof secret !== "string" || secret.length > 256)) {
      return { ok: false, error: "invalid_webhook_secret", code: 400 };
    }

    return {
      ok: true,
      value: {
        url: urlRes.value,
        method: method ?? "POST",
        headers: normalizedHeaders,
        secret: secret && secret.length > 0 ? secret : undefined,
      },
    };
  },

  async send(input: ProviderSendInput): Promise<ProviderSendResult> {
    const config = input.target.config as WebhookTargetConfig;

    // Defense-in-depth send-time SSRF validation
    const urlCheck = validateWebhookUrl(config.url);
    if (!urlCheck.ok) {
      return {
        ok: false,
        retryable: false,
        errorCode: urlCheck.error,
        statusCode: 502,
      };
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const body = JSON.stringify({
      event: "notification",
      version: input.env.VERSION ?? APP_VERSION,
      target: input.target.slug,
      project: input.payload.project ?? null,
      level: input.payload.level,
      title: input.payload.title,
      message: input.payload.message,
      tags: input.payload.tags,
      metadata: input.payload.metadata,
      link: input.payload.link ?? null,
      silent: input.silent,
      timestamp: new Date().toISOString(),
    });

    const headers: Record<string, string> = {
      ...(config.headers ?? {}),
      "content-type": "application/json; charset=UTF-8",
      "user-agent": `NotifyHub/${input.env.VERSION ?? APP_VERSION}`,
      "x-notifyhub-timestamp": timestamp,
    };

    if (config.secret) {
      headers["x-notifyhub-signature-256"] = await signWebhookPayload(
        config.secret,
        `${timestamp}.${body}`,
      );
    }

    try {
      const response = await fetch(urlCheck.value, {
        method: config.method ?? "POST",
        headers,
        body,
        redirect: "manual",
      });

      if (response.status >= 300 && response.status < 400) {
        return {
          ok: false,
          retryable: false,
          errorCode: "webhook_redirect_blocked",
          statusCode: 502,
        };
      }

      if (response.ok) {
        return {
          ok: true,
          externalMessageId: response.headers.get("x-request-id") ?? String(response.status),
          statusCode: 200,
        };
      }

      return {
        ok: false,
        retryable: response.status === 429 || response.status >= 500,
        errorCode: `webhook_http_${response.status}`,
        statusCode: 502,
      };
    } catch {
      return {
        ok: false,
        retryable: true,
        errorCode: "webhook_network_error",
        statusCode: 502,
      };
    }
  },
};
