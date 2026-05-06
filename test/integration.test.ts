import { beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import worker from "../src/index";
import { buildTokenStorageKey, hashSha256Hex, resetRateLimitState } from "../src/auth";
import type { ChannelConfig } from "../src/types";

function executionContext(): ExecutionContext {
  return {
    waitUntil(): void {
      return;
    },
    passThroughOnException(): void {
      return;
    },
  };
}

async function seedToken(
  token: string,
  channel: string,
  tokenId = "token-integration",
): Promise<void> {
  const tokenHash = await hashSha256Hex(token);
  const key = await buildTokenStorageKey(token);

  await env.NOTIFY_KV.put(
    key,
    JSON.stringify({
      token_id: tokenId,
      token_hash: tokenHash,
      channels: [channel],
    }),
  );
}

async function seedChannel(
  channel: string,
  config: ChannelConfig,
): Promise<void> {
  await env.NOTIFY_KV.put(`channel:${channel}`, JSON.stringify(config));
}

describe("integration", () => {
  beforeEach(async () => {
    resetRateLimitState();
    vi.restoreAllMocks();
    await env.NOTIFY_KV.delete("config:rate_limit");
  });

  it("返回健康状态和版本号", async () => {
    const response = await worker.fetch!(
      new Request("https://example.com/health", { method: "GET" }),
      env,
      executionContext(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      version: "test",
    });
  });

  it("通过 /channels 管理端点写入 KV 路由配置", async () => {
    const response = await worker.fetch!(
      new Request("https://example.com/channels", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.MASTER_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "upsert",
          channel: "ops-alerts",
          chat_id: "-1001234567890",
          name: "运维告警",
          allowed_levels: ["error", "warning"],
          token_ids: ["token-integration"],
        }),
      }),
      env,
      executionContext(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      action: "upsert",
      channel: "ops-alerts",
    });

    expect(await env.NOTIFY_KV.get("channel:ops-alerts")).not.toBeNull();
  });

  it("完整处理一次通知发送流程", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const channel = `deploy-${suffix}`;
    const token = `notify-token-${suffix}`;
    await seedToken(token, channel, "token-delivery");
    await seedChannel(channel, {
      chat_id: "-1001234567890",
      name: "生产部署通知",
      allowed_levels: ["error", "warning", "success"],
      token_ids: ["token-delivery"],
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const payload = JSON.parse(String(init?.body)) as {
          chat_id: string;
          text: string;
          parse_mode: string;
        };

        expect(payload.chat_id).toBe("-1001234567890");
        expect(payload.parse_mode).toBe("MarkdownV2");
        expect(payload.text).toContain("🔴 *Build Failed*");
        expect(payload.text).toContain("⏰ time:");

        return new Response(
          JSON.stringify({
            ok: true,
            result: {
              message_id: 42,
            },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      },
    );

    const response = await worker.fetch!(
      new Request("https://example.com/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "CF-Connecting-IP": "203.0.113.10",
        },
        body: JSON.stringify({
          channel,
          level: "error",
          title: "Build Failed",
          message: "exit code 1",
          metadata: {
            project: "notifyhub",
          },
        }),
      }),
      env,
      executionContext(),
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      message_id: 42,
    });
  });

  it("在 level 不被允许时跳过 Telegram 发送", async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const channel = `skip-${suffix}`;
    const token = `notify-skip-${suffix}`;
    await seedToken(token, channel, "token-skip");
    await seedChannel(channel, {
      chat_id: "-1001234567890",
      name: "只收成功通知",
      allowed_levels: ["success"],
      token_ids: ["token-skip"],
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (): Promise<Response> => {
        throw new Error("should not call telegram");
      },
    );

    const response = await worker.fetch!(
      new Request("https://example.com/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          channel,
          level: "error",
          title: "Skip Me",
          message: "not allowed level",
        }),
      }),
      env,
      executionContext(),
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      filtered: true,
    });
  });
});
