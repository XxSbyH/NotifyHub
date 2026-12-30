import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import { createHmacSignature } from "../src/auth";
import { telegramProvider } from "../src/providers/telegram";
import { webhookProvider } from "../src/providers/webhook";
import { isWithinQuietHours } from "../src/routing";
import type { TargetRecord } from "../src/types";

function makeTarget(overrides: Partial<TargetRecord>): TargetRecord {
  return {
    id: "tgt_1",
    slug: "default",
    name: "Default",
    provider: "telegram",
    config: { chat_id: "-1001234567890" },
    allowed_levels: ["debug", "info", "success", "warning", "error", "critical"],
    silent_levels: ["debug", "info"],
    default_dedup_ttl: 0,
    is_default: true,
    enabled: true,
    created_at: 0,
    updated_at: 0,
    ...overrides,
  };
}

describe("providers & quiet hours", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Telegram Provider 支持 Forum Topic thread_id 与 disable_notification", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const res = await telegramProvider.send({
      target: makeTarget({ config: { chat_id: "-100999", thread_id: 42 } }),
      payload: {
        project: "svc",
        level: "info",
        title: "Topic Test",
        message: "hello topic",
        tags: [],
        metadata: {},
      },
      silent: true,
      env,
    });

    expect(res.ok).toBe(true);
    expect(res.externalMessageId).toBe("99");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)) as Record<string, unknown>;
    expect(sentBody.message_thread_id).toBe(42);
    expect(sentBody.disable_notification).toBe(true);
    expect(sentBody.parse_mode).toBe("MarkdownV2");
  });

  it("Telegram MarkdownV2 报 400 时自动降级纯文本重发", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error_code: 400, description: "can't parse entities" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, result: { message_id: 101 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const res = await telegramProvider.send({
      target: makeTarget({}),
      payload: {
        level: "error",
        title: "Fallback Test",
        message: "bad markdown",
        tags: [],
        metadata: {},
      },
      silent: false,
      env,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
    expect(res.fallbackPlain).toBe(true);
    expect(res.externalMessageId).toBe("101");
    const secondBody = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)) as Record<string, unknown>;
    expect(secondBody.parse_mode).toBeUndefined();
  });

  it("Webhook Provider 发出标准 JSON 并附带可验证的 HMAC 签名", async () => {
    let capturedBody = "";
    let capturedTs = "";
    let capturedSig = "";

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (_url, init) => {
      capturedBody = String(init?.body ?? "");
      const headers = new Headers(init?.headers);
      capturedTs = headers.get("x-notifyhub-timestamp") ?? "";
      capturedSig = headers.get("x-notifyhub-signature-256") ?? "";
      return new Response("ok", { status: 200, headers: { "x-request-id": "wh-msg-7" } });
    });

    const res = await webhookProvider.send({
      target: makeTarget({
        slug: "ops-hook",
        provider: "webhook",
        config: { url: "https://hooks.example.com/events", secret: "whsec_demo" },
      }),
      payload: {
        project: "billing",
        level: "warning",
        title: "延迟升高",
        message: "P99 > 800ms",
        tags: ["prod"],
        metadata: { region: "sg" },
      },
      silent: false,
      env,
    });

    expect(res.ok).toBe(true);
    expect(res.externalMessageId).toBe("wh-msg-7");
    const expectedSig = await createHmacSignature("whsec_demo", `${capturedTs}.${capturedBody}`);
    expect(capturedSig).toBe(expectedSig);
  });

  it("免打扰时段正确处理跨午夜区间与紧急级别穿透", () => {
    const qh = {
      enabled: true,
      start: "23:00",
      end: "08:00",
      timezone_offset_minutes: 480, // Asia/Shanghai (UTC+8)
      bypass_levels: ["error" as const, "critical" as const],
    };

    // 2026-01-15 16:30 UTC = 2026-01-16 00:30 Beijing Time (inside quiet hours)
    const midnightBjt = new Date("2026-01-15T16:30:00.000Z");
    expect(isWithinQuietHours(qh, "warning", midnightBjt)).toBe(true);
    expect(isWithinQuietHours(qh, "error", midnightBjt)).toBe(false);

    // 2026-01-15 04:00 UTC = 2026-01-15 12:00 Beijing Time (outside quiet hours)
    const noonBjt = new Date("2026-01-15T04:00:00.000Z");
    expect(isWithinQuietHours(qh, "warning", noonBjt)).toBe(false);
  });

  it("Telegram 429 短等待同步微重试成功，长等待标记 retryable 交由 DO 异步重试", async () => {
    const shortSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error_code: 429, parameters: { retry_after: 1 } }), {
          status: 429,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, result: { message_id: 201 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const shortRes = await telegramProvider.send({
      target: makeTarget({}),
      payload: { level: "warning", title: "429 Short", message: "retry me", tags: [], metadata: {} },
      silent: false,
      env,
    });
    expect(shortSpy).toHaveBeenCalledTimes(2);
    expect(shortRes.ok).toBe(true);
    expect(shortRes.externalMessageId).toBe("201");

    vi.restoreAllMocks();

    const longSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error_code: 429, parameters: { retry_after: 15 } }), {
        status: 429,
        headers: { "content-type": "application/json" },
      }),
    );

    const longRes = await telegramProvider.send({
      target: makeTarget({}),
      payload: { level: "warning", title: "429 Long", message: "queue me", tags: [], metadata: {} },
      silent: false,
      env,
    });
    expect(longSpy).toHaveBeenCalledTimes(1);
    expect(longRes.ok).toBe(false);
    expect(longRes.retryable).toBe(true);
    expect(longRes.retryAfterSeconds).toBe(15);
    expect(longRes.errorCode).toBe("telegram_rate_limited");
  });

  it("Webhook 发送期拦截 302 重定向与篡改后的内网 URL", async () => {
    const redirectSpy = vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (_url, init) => {
      expect(init?.redirect).toBe("manual");
      return new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data" },
      });
    });

    const redirectRes = await webhookProvider.send({
      target: makeTarget({
        slug: "wh-redir",
        provider: "webhook",
        config: { url: "https://hooks.example.com/redir" },
      }),
      payload: { level: "info", title: "Redir", message: "test", tags: [], metadata: {} },
      silent: false,
      env,
    });
    expect(redirectSpy).toHaveBeenCalledTimes(1);
    expect(redirectRes).toMatchObject({
      ok: false,
      retryable: false,
      errorCode: "webhook_redirect_blocked",
      statusCode: 502,
    });

    vi.restoreAllMocks();
    const tamperedSpy = vi.spyOn(globalThis, "fetch");
    const tamperedRes = await webhookProvider.send({
      target: makeTarget({
        slug: "wh-tampered",
        provider: "webhook",
        config: { url: "http://[::ffff:127.0.0.1]/admin" },
      }),
      payload: { level: "info", title: "Tampered", message: "test", tags: [], metadata: {} },
      silent: false,
      env,
    });
    expect(tamperedSpy).not.toHaveBeenCalled();
    expect(tamperedRes).toMatchObject({
      ok: false,
      retryable: false,
      errorCode: "webhook_url_blocked",
    });
  });
});
