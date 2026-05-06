import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import {
  buildTokenStorageKey,
  createHmacSignature,
  hashSha256Hex,
  authenticateRequest,
  resetRateLimitState,
  verifyAdminRequest,
} from "../src/auth";

async function seedTokenRecord(
  token: string,
  options: {
    tokenId?: string;
    channels?: string[];
    ipAllowlist?: string[];
  } = {},
): Promise<void> {
  const tokenHash = await hashSha256Hex(token);
  const key = await buildTokenStorageKey(token);

  await env.NOTIFY_KV.put(
    key,
    JSON.stringify({
      token_id: options.tokenId ?? "token-test",
      token_hash: tokenHash,
      channels: options.channels ?? ["deploy-prod"],
      ip_allowlist: options.ipAllowlist,
    }),
  );
}

describe("auth", () => {
  beforeEach(async () => {
    resetRateLimitState();
    await env.NOTIFY_KV.delete("config:rate_limit");
  });

  it("允许 Bearer Token 鉴权通过", async () => {
    const token = "notify-token-success";
    await seedTokenRecord(token, {
      tokenId: "token-success",
      channels: ["deploy-prod", "ci"],
    });

    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "CF-Connecting-IP": "203.0.113.10",
      },
    });

    const result = await authenticateRequest(request, env, "{}");

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.value.method).toBe("bearer");
      expect(result.value.tokenId).toBe("token-success");
      expect(result.value.channels).toEqual(["deploy-prod", "ci"]);
    }
  });

  it("拒绝不在 IP 白名单中的 Bearer 请求", async () => {
    const token = "notify-token-ip-blocked";
    await seedTokenRecord(token, {
      ipAllowlist: ["198.51.100.8"],
    });

    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "CF-Connecting-IP": "203.0.113.10",
      },
    });

    const result = await authenticateRequest(request, env, "{}");

    expect(result).toEqual({
      ok: false,
      error: "ip_not_allowed",
      code: 403,
    });
  });

  it("拒绝未知 Bearer Token", async () => {
    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        Authorization: "Bearer unknown-token",
      },
    });

    const result = await authenticateRequest(request, env, "{}");

    expect(result).toEqual({
      ok: false,
      error: "invalid_token",
      code: 401,
    });
  });

  it("允许合法的 HMAC 签名请求", async () => {
    const rawBody = JSON.stringify({
      channel: "deploy-prod",
      level: "error",
      title: "部署失败",
      message: "main.go 编译失败",
    });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await createHmacSignature(
      env.MASTER_SECRET,
      `${timestamp}.${rawBody}`,
    );

    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        "X-Signature-256": signature,
        "X-Timestamp": timestamp,
        "CF-Connecting-IP": "192.0.2.4",
      },
    });

    const result = await authenticateRequest(request, env, rawBody);

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.value.method).toBe("hmac");
      expect(result.value.principal).toBe("hmac:192.0.2.4");
    }
  });

  it("拒绝超出时间窗口的 HMAC 请求", async () => {
    const rawBody = "{\"channel\":\"deploy-prod\"}";
    const timestamp = (Math.floor(Date.now() / 1000) - 301).toString();
    const signature = await createHmacSignature(
      env.MASTER_SECRET,
      `${timestamp}.${rawBody}`,
    );

    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        "X-Signature-256": signature,
        "X-Timestamp": timestamp,
      },
    });

    const result = await authenticateRequest(request, env, rawBody);

    expect(result).toEqual({
      ok: false,
      error: "timestamp_out_of_window",
      code: 408,
    });
  });

  it("拒绝被篡改的 HMAC 请求", async () => {
    const rawBody = "{\"channel\":\"deploy-prod\"}";
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await createHmacSignature(
      env.MASTER_SECRET,
      `${timestamp}.${rawBody}`,
    );

    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        "X-Signature-256": `${signature}00`,
        "X-Timestamp": timestamp,
      },
    });

    const result = await authenticateRequest(request, env, rawBody);

    expect(result).toEqual({
      ok: false,
      error: "invalid_signature",
      code: 401,
    });
  });

  it("按照 KV 覆盖值执行限流", async () => {
    const token = "notify-token-rate-limit";
    await seedTokenRecord(token, {
      tokenId: "token-rate-limit",
    });
    await env.NOTIFY_KV.put(
      "config:rate_limit",
      JSON.stringify({
        limit: 1,
        window_seconds: 60,
      }),
    );

    const request = new Request("https://example.com/notify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const first = await authenticateRequest(request, env, "{}");
    const second = await authenticateRequest(request, env, "{}");

    expect(first.ok).toBe(true);
    expect(second).toEqual({
      ok: false,
      error: "rate_limit_exceeded",
      code: 429,
    });
  });

  it("校验管理端点 Master Token", () => {
    const successRequest = new Request("https://example.com/channels", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.MASTER_TOKEN}`,
      },
    });
    const failureRequest = new Request("https://example.com/channels", {
      method: "POST",
      headers: {
        Authorization: "Bearer invalid-master-token",
      },
    });

    expect(verifyAdminRequest(successRequest, env).ok).toBe(true);
    expect(verifyAdminRequest(failureRequest, env)).toEqual({
      ok: false,
      error: "invalid_master_token",
      code: 401,
    });
  });
});
