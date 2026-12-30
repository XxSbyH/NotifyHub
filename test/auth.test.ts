import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import {
  REQUEST_BODY_LIMIT_BYTES,
  authenticateNotifyRequest,
  createHmacSignature,
  generateApiKeyMaterial,
  readBoundedBody,
  verifyAdminRequest,
} from "../src/auth";
import { createApiKey, updateSystemSettings } from "../src/store";
import { setupDatabase } from "./helpers";

async function seedKey(
  options: {
    name?: string;
    allowedTargets?: string[];
    ipAllowlist?: string[];
    allowUrlPush?: boolean;
    rateLimitOverride?: number;
    enabled?: boolean;
  } = {},
): Promise<{ plaintext: string; id: string }> {
  const mat = await generateApiKeyMaterial();
  const created = await createApiKey(
    env.DB,
    {
      name: options.name ?? "test-key",
      allowed_targets: options.allowedTargets ?? ["*"],
      ip_allowlist: options.ipAllowlist ?? [],
      allow_url_push: options.allowUrlPush ?? false,
      rate_limit_override: options.rateLimitOverride,
      enabled: options.enabled ?? true,
    },
    mat.prefix,
    mat.hash,
  );
  if (!created.ok) {
    throw new Error(created.error);
  }
  return { plaintext: mat.plaintext, id: created.value.id };
}

describe("auth", () => {
  beforeEach(async () => {
    await setupDatabase();
  });

  it("允许有效 Bearer API Key 鉴权通过", async () => {
    const key = await seedKey({ allowedTargets: ["default", "ops"] });
    const req = new Request("https://example.com/v1/notify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key.plaintext}`,
        "CF-Connecting-IP": "203.0.113.10",
      },
    });

    const res = await authenticateNotifyRequest(req, env, "{}");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.method).toBe("bearer");
      expect(res.value.keyId).toBe(key.id);
      expect(res.value.allowedTargets).toEqual(["default", "ops"]);
    }
  });

  it("拒绝已停用、未知或不在 IP 白名单内的 Bearer Key", async () => {
    const disabled = await seedKey({ enabled: false });
    const blockedIp = await seedKey({ ipAllowlist: ["198.51.100.8"] });

    const r1 = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { Authorization: `Bearer ${disabled.plaintext}` },
      }),
      env,
      "{}",
    );
    expect(r1).toEqual({ ok: false, error: "token_disabled", code: 403 });

    const r2 = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${blockedIp.plaintext}`,
          "CF-Connecting-IP": "203.0.113.99",
        },
      }),
      env,
      "{}",
    );
    expect(r2).toEqual({ ok: false, error: "ip_not_allowed", code: 403 });

    const r3 = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { Authorization: "Bearer nh_nonexistent" },
      }),
      env,
      "{}",
    );
    expect(r3).toEqual({ ok: false, error: "invalid_token", code: 401 });
  });

  it("URL 快捷推送默认关闭，显式启用后放行", async () => {
    const defaultKey = await seedKey({ allowUrlPush: false });
    const urlEnabledKey = await seedKey({ allowUrlPush: true });

    const denied = await authenticateNotifyRequest(
      new Request("https://example.com/v1/send/x"),
      env,
      "",
      defaultKey.plaintext,
    );
    expect(denied).toEqual({ ok: false, error: "url_push_disabled", code: 403 });

    const allowed = await authenticateNotifyRequest(
      new Request("https://example.com/v1/send/x"),
      env,
      "",
      urlEnabledKey.plaintext,
    );
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.value.method).toBe("url_key");
    }
  });

  it("校验 HMAC 签名：放行合法请求，拒绝过期、篡改及非法尾随时间戳", async () => {
    const rawBody = JSON.stringify({ message: "hello hmac" });
    const ts = Math.floor(Date.now() / 1000).toString();
    const sig = await createHmacSignature(env.MASTER_SECRET, `${ts}.${rawBody}`);

    const okRes = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          "X-Timestamp": ts,
          "X-Signature-256": sig,
          "CF-Connecting-IP": `192.0.2.${Math.floor(Math.random() * 200) + 1}`,
        },
      }),
      env,
      rawBody,
    );
    expect(okRes.ok).toBe(true);

    const expiredTs = (Math.floor(Date.now() / 1000) - 301).toString();
    const expiredSig = await createHmacSignature(env.MASTER_SECRET, `${expiredTs}.${rawBody}`);
    const expiredRes = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { "X-Timestamp": expiredTs, "X-Signature-256": expiredSig },
      }),
      env,
      rawBody,
    );
    expect(expiredRes).toEqual({ ok: false, error: "timestamp_out_of_window", code: 408 });

    const malformedTs = `${ts}abc`;
    const malformedSig = await createHmacSignature(env.MASTER_SECRET, `${malformedTs}.${rawBody}`);
    const malformedRes = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { "X-Timestamp": malformedTs, "X-Signature-256": malformedSig },
      }),
      env,
      rawBody,
    );
    expect(malformedRes).toEqual({ ok: false, error: "invalid_signature", code: 401 });

    const tamperedRes = await authenticateNotifyRequest(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { "X-Timestamp": ts, "X-Signature-256": `${sig}ff` },
      }),
      env,
      rawBody,
    );
    expect(tamperedRes).toEqual({ ok: false, error: "invalid_signature", code: 401 });
  });

  it("通过 SQLite Durable Object 执行精准限流（支持 Key 级覆盖与全局配置）", async () => {
    await updateSystemSettings(env.DB, {
      rate_limit: { limit: 1, window_seconds: 60 },
    });
    const key = await seedKey();
    const req = new Request("https://example.com/v1/notify", {
      method: "POST",
      headers: { Authorization: `Bearer ${key.plaintext}` },
    });

    const first = await authenticateNotifyRequest(req, env, "{}");
    const second = await authenticateNotifyRequest(req, env, "{}");
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, error: "rate_limit_exceeded", code: 429 });
  });

  it("管理员鉴权严格校验 MASTER_TOKEN，绝不回退 MASTER_SECRET", async () => {
    const okRes = await verifyAdminRequest(
      new Request("https://example.com/v1/admin/overview", {
        headers: {
          Authorization: `Bearer ${env.MASTER_TOKEN}`,
          "CF-Connecting-IP": "198.51.100.1",
        },
      }),
      env,
    );
    expect(okRes.ok).toBe(true);

    const secretAsAdmin = await verifyAdminRequest(
      new Request("https://example.com/v1/admin/overview", {
        headers: {
          Authorization: `Bearer ${env.MASTER_SECRET}`,
          "CF-Connecting-IP": "198.51.100.2",
        },
      }),
      env,
    );
    expect(secretAsAdmin).toEqual({ ok: false, error: "invalid_master_token", code: 401 });
  });

  it("管理员连续鉴权失败 20 次后触发 DO 防爆破 429 锁定", async () => {
    const attackerIp = `203.0.113.${Math.floor(Math.random() * 100) + 120}`;

    for (let i = 0; i < 20; i += 1) {
      const bad = await verifyAdminRequest(
        new Request("https://example.com/v1/admin/overview", {
          headers: {
            Authorization: "Bearer wrong-admin-token",
            "CF-Connecting-IP": attackerIp,
          },
        }),
        env,
      );
      expect(bad).toEqual({ ok: false, error: "invalid_master_token", code: 401 });
    }

    // 21st request (even with valid token) must be locked out with 429
    const locked = await verifyAdminRequest(
      new Request("https://example.com/v1/admin/overview", {
        headers: {
          Authorization: `Bearer ${env.MASTER_TOKEN}`,
          "CF-Connecting-IP": attackerIp,
        },
      }),
      env,
    );
    expect(locked).toEqual({ ok: false, error: "rate_limit_exceeded", code: 429 });
  });

  it("流式体长校验拒绝超过 10KB 的请求体", async () => {
    const oversized = "a".repeat(REQUEST_BODY_LIMIT_BYTES + 1);
    const req = new Request("https://example.com/v1/notify", {
      method: "POST",
      body: oversized,
    });
    const res = await readBoundedBody(req);
    expect(res).toEqual({ ok: false, error: "payload_too_large", code: 413 });
  });
});
