import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSchemaCache } from "../src/schema";
import { APP_VERSION, SCHEMA_VERSION } from "../src/version";
import { adminHeaders, dispatch, setupDatabase } from "./helpers";

function mockTelegramSuccess(messageId = 42): Response {
  return new Response(JSON.stringify({ ok: true, result: { message_id: messageId } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("integration (v1.0 full lifecycle)", () => {
  beforeEach(async () => {
    await setupDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("返回健康状态、版本号与版本契约响应头", async () => {
    const res = await dispatch(new Request("https://example.com/health"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-notifyhub-version")).toBe(APP_VERSION);
    expect(res.headers.get("x-api-version")).toBe("v1");
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(await res.json()).toEqual({
      status: "ok",
      version: APP_VERSION,
      api_version: "v1",
      schema_version: SCHEMA_VERSION,
    });
  });

  it("内置 Web Console (/admin) 返回严格安全头与零敏感数据 HTML", async () => {
    const res = await dispatch(new Request("https://example.com/admin"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    const html = await res.text();
    expect(html).toContain("NotifyHub");
    expect(html).not.toContain(env.MASTER_TOKEN);
    expect(html).not.toContain(env.BOT_TOKEN);
  });

  it("零绑定直推闭环：建默认目标 -> 签发 Key -> 新项目免注册直推 -> 自动发现项目 & D1 审计", async () => {
    // 1. 创建默认 Telegram 目标
    const tgtRes = await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "default",
          name: "默认通知群",
          provider: "telegram",
          config: { chat_id: "-1001234567890" },
          is_default: true,
        }),
      }),
    );
    expect(tgtRes.status).toBe(200);

    // 2. 签发通用 API Key
    const keyRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          name: "通用接入 Key",
          allowed_targets: ["*"],
          allow_url_push: true,
        }),
      }),
    );
    expect(keyRes.status).toBe(201);
    const keyBody = (await keyRes.json()) as {
      ok: true;
      plaintext_key: string;
      key: { id: string; key_prefix: string };
    };
    expect(keyBody.plaintext_key.startsWith("nh_")).toBe(true);

    // 列出 Key 不暴露明文或哈希
    const listKeysRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", { headers: adminHeaders() }),
    );
    const listKeysJson = (await listKeysRes.json()) as { items: Array<Record<string, unknown>> };
    expect(listKeysJson.items).toHaveLength(1);
    expect(listKeysJson.items[0].key_hash).toBeUndefined();

    // 3. 外部新项目零绑定直推（无需传 target / level / title）
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockTelegramSuccess(777))
      .mockResolvedValueOnce(mockTelegramSuccess(778))
      .mockResolvedValueOnce(mockTelegramSuccess(779));

    const pushRes = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keyBody.plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project: "brand-new-crawler",
          message: "今日抓取完成",
        }),
      }),
    );
    expect(pushRes.status).toBe(200);
    const pushJson = (await pushRes.json()) as { ok: true; message_id: number; target: string };
    expect(pushJson.message_id).toBe(777);
    expect(pushJson.target).toBe("default");

    // 4. text/plain 管道直推
    const pipeRes = await dispatch(
      new Request("https://example.com/v1/notify?project=cron-job&level=success", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keyBody.plaintext_key}`,
          "Content-Type": "text/plain",
        },
        body: "备份完成 500MB",
      }),
    );
    expect(pipeRes.status).toBe(200);

    // 5. URL 快捷推
    const urlPushRes = await dispatch(
      new Request(
        `https://example.com/v1/send/${encodeURIComponent(keyBody.plaintext_key)}?project=shortcut&message=QuickHello`,
      ),
    );
    expect(urlPushRes.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // 6. 验证自动项目发现 & D1 审计日志 & Overview
    const projRes = await dispatch(
      new Request("https://example.com/v1/admin/projects", { headers: adminHeaders() }),
    );
    const projJson = (await projRes.json()) as { items: Array<{ project: string }> };
    const names = projJson.items.map((p) => p.project);
    expect(names).toContain("brand-new-crawler");
    expect(names).toContain("cron-job");
    expect(names).toContain("shortcut");

    const delivRes = await dispatch(
      new Request("https://example.com/v1/admin/deliveries?project=brand-new-crawler", {
        headers: adminHeaders(),
      }),
    );
    const delivJson = (await delivRes.json()) as {
      total: number;
      items: Array<Record<string, unknown>>;
    };
    expect(delivJson.total).toBe(1);
    expect(delivJson.items[0].outcome).toBe("sent");
    expect(delivJson.items[0].message).toBeUndefined();

    const overviewRes = await dispatch(
      new Request("https://example.com/v1/admin/overview", { headers: adminHeaders() }),
    );
    const overviewJson = (await overviewRes.json()) as {
      deliveries_24h: { sent: number };
      counts: { projects: number; targets: number; keys: number };
    };
    expect(overviewJson.deliveries_24h.sent).toBe(3);
    expect(overviewJson.counts.projects).toBe(3);
  });

  it("智能路由多目标扇出 + 消息模板渲染", async () => {
    await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "tg-ops",
          name: "TG 运维群",
          provider: "telegram",
          config: { chat_id: "-1001" },
          is_default: true,
        }),
      }),
    );
    await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "wh-ops",
          name: "Webhook 镜像",
          provider: "webhook",
          config: { url: "https://hooks.example.com/ops" },
        }),
      }),
    );
    await dispatch(
      new Request("https://example.com/v1/admin/rules", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          name: "严重告警双通道扇出",
          priority: 10,
          match_project: "prod-*",
          match_levels: ["error", "critical"],
          match_tags: ["alert"],
          target_slugs: ["tg-ops", "wh-ops"],
        }),
      }),
    );
    await dispatch(
      new Request("https://example.com/v1/admin/templates", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "svc_down",
          name: "服务宕机模板",
          default_level: "error",
          title_template: "{{project}} 实例异常",
          message_template: "节点 {{node|unknown}} 响应超时 {{ms}}ms",
        }),
      }),
    );

    const keyRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "fanout-key", allowed_targets: ["*"] }),
      }),
    );
    const { plaintext_key } = (await keyRes.json()) as { plaintext_key: string };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockTelegramSuccess(501))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const notifyRes = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project: "prod-api",
          template: "svc_down",
          tags: ["alert"],
          vars: { node: "hk-01", ms: 5200 },
        }),
      }),
    );

    expect(notifyRes.status).toBe(200);
    const body = (await notifyRes.json()) as {
      ok: true;
      deliveries: Array<{ target: string; outcome: string }>;
    };
    expect(body.deliveries).toHaveLength(2);
    expect(body.deliveries.every((d) => d.outcome === "sent")).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const tgPayload = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)) as { text: string };
    expect(tgPayload.text).toContain("prod\\-api 实例异常");
    expect(tgPayload.text).toContain("hk\\-01");
  });

  it("DO 防抖去重抑制重复告警 + DO Alarm 后台异步重试下游 503 故障", async () => {
    const slug = `resilient-${crypto.randomUUID().slice(0, 6)}`;
    await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug,
          name: "Resilient Target",
          provider: "telegram",
          config: { chat_id: "-100888" },
          is_default: true,
        }),
      }),
    );
    const keyRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "resilient-key", allowed_targets: ["*"] }),
      }),
    );
    const { plaintext_key } = (await keyRes.json()) as { plaintext_key: string };

    // 1. Dedup test
    const dedupSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockTelegramSuccess(601));

    const first = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project: "monitor",
          message: "CPU 99%",
          dedup_key: "cpu-high",
          dedup_ttl: 300,
        }),
      }),
    );
    expect(first.status).toBe(200);

    const second = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project: "monitor",
          message: "CPU 99%",
          dedup_key: "cpu-high",
          dedup_ttl: 300,
        }),
      }),
    );
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ ok: true, deduplicated: true });
    expect(dedupSpy).toHaveBeenCalledTimes(1);

    // 2. Async Retry via Durable Object Alarm
    vi.restoreAllMocks();
    await dispatch(
      new Request("https://example.com/v1/admin/settings", {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({
          retry_policy: { enabled: true, delays_seconds: [1] },
        }),
      }),
    );

    let callIndex = 0;
    const retrySpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Response("upstream unavailable", { status: 503 });
      }
      return mockTelegramSuccess(909);
    });

    const retryReq = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          project: "retry-svc",
          level: "error",
          message: "important alert",
        }),
      }),
    );

    expect(retryReq.status).toBe(202);
    expect(await retryReq.json()).toMatchObject({ ok: true, queued_for_retry: true });

    // Wait 1.1s so next_run_at <= Date.now(), then run DO alarm
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const stub = env.NOTIFY_STATE.get(env.NOTIFY_STATE.idFromName(`target:${slug}`));
    const ran = await runDurableObjectAlarm(stub);
    expect(ran).toBe(true);
    expect(retrySpy).toHaveBeenCalledTimes(2);

    const logRes = await dispatch(
      new Request("https://example.com/v1/admin/deliveries?project=retry-svc", {
        headers: adminHeaders(),
      }),
    );
    const logJson = (await logRes.json()) as {
      items: Array<{ outcome: string; retry_count: number; external_message_id?: string }>;
    };
    expect(logJson.items).toContainEqual(
      expect.objectContaining({
        outcome: "sent",
        retry_count: 1,
        external_message_id: "909",
      }),
    );
  });

  it("向下兼容旧版 POST /channels、POST /notify 与一键测通端点", async () => {
    const chRes = await dispatch(
      new Request("https://example.com/channels", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          action: "upsert",
          channel: "legacy-ops",
          chat_id: "-100555",
          name: "旧版通道",
          allowed_levels: ["error"],
        }),
      }),
    );
    expect(chRes.status).toBe(200);
    expect(await chRes.json()).toEqual({ ok: true, action: "upsert", channel: "legacy-ops" });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(mockTelegramSuccess(301))
      .mockResolvedValueOnce(mockTelegramSuccess(302));

    // 一键测通
    const testRes = await dispatch(
      new Request("https://example.com/v1/admin/targets/legacy-ops/test", {
        method: "POST",
        headers: adminHeaders(),
      }),
    );
    expect(testRes.status).toBe(200);
    expect(await testRes.json()).toMatchObject({ ok: true, target: "legacy-ops", message_id: 301 });

    // 旧版 POST /notify + level 过滤
    const keyRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "legacy-key", allowed_targets: ["legacy-ops"] }),
      }),
    );
    const { plaintext_key } = (await keyRes.json()) as { plaintext_key: string };

    const filteredRes = await dispatch(
      new Request("https://example.com/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          channel: "legacy-ops",
          level: "info",
          title: "Skip",
          message: "should be filtered",
        }),
      }),
    );
    expect(filteredRes.status).toBe(200);
    expect(await filteredRes.json()).toMatchObject({ ok: true, filtered: true });

    const sentRes = await dispatch(
      new Request("https://example.com/notify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${plaintext_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          channel: "legacy-ops",
          level: "error",
          title: "Legacy Alert",
          message: "error occurred",
        }),
      }),
    );
    expect(sentRes.status).toBe(200);
    expect(await sentRes.json()).toMatchObject({ ok: true, message_id: 302 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const delRes = await dispatch(
      new Request("https://example.com/channels", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ action: "delete", channel: "legacy-ops" }),
      }),
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ ok: true, action: "delete", channel: "legacy-ops" });
  });

  it("停用路由规则或 Key 默认目标后拒绝投递，绝不静默串群到全局默认目标", async () => {
    await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "global-default",
          name: "全局默认群",
          provider: "telegram",
          config: { chat_id: "-10010" },
          is_default: true,
        }),
      }),
    );
    await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "paused-target",
          name: "已暂停目标",
          provider: "telegram",
          config: { chat_id: "-10020" },
          enabled: false,
        }),
      }),
    );
    await dispatch(
      new Request("https://example.com/v1/admin/rules", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          name: "规则指向暂停目标",
          match_project: "paused-proj",
          target_slugs: ["paused-target"],
        }),
      }),
    );

    const kRuleRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "rule-key", allowed_targets: ["*"] }),
      }),
    );
    const { plaintext_key: ruleKey } = (await kRuleRes.json()) as { plaintext_key: string };

    const kDefRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          name: "pinned-key",
          default_target: "paused-target",
          allowed_targets: ["*"],
        }),
      }),
    );
    const { plaintext_key: pinnedKey } = (await kDefRes.json()) as { plaintext_key: string };

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const r1 = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { Authorization: `Bearer ${ruleKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ project: "paused-proj", message: "should not leak" }),
      }),
    );
    expect(r1.status).toBe(403);
    expect(await r1.json()).toMatchObject({ ok: false, error: "target_not_found" });

    const r2 = await dispatch(
      new Request("https://example.com/v1/notify", {
        method: "POST",
        headers: { Authorization: `Bearer ${pinnedKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ project: "other-proj", message: "should not leak" }),
      }),
    );
    expect(r2.status).toBe(403);
    expect(await r2.json()).toMatchObject({ ok: false, error: "target_not_found" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("日志脱敏保护：/v1/send/:key 遇到 404 或非法 URL 编码时绝不记录明文 Key", async () => {
    const secretKey = "nh_top_secret_do_not_log_123456";
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Trailing slash falls into 404
    const r404 = await dispatch(new Request(`https://example.com/v1/send/${secretKey}/`));
    expect(r404.status).toBe(404);

    // Malformed percent encoding
    const rBadPct = await dispatch(new Request(`https://example.com/v1/send/${secretKey}%ZZ`));
    expect(rBadPct.status).toBe(401);

    // Malformed admin path param returns 400 (not 500)
    const rAdminBad = await dispatch(
      new Request("https://example.com/v1/admin/targets/%ZZ", {
        method: "DELETE",
        headers: adminHeaders(),
      }),
    );
    expect(rAdminBad.status).toBe(400);
    expect(await rAdminBad.json()).toMatchObject({ ok: false, error: "invalid_path_param" });

    const allLogs = [
      ...logSpy.mock.calls.map((c) => String(c[0])),
      ...errSpy.mock.calls.map((c) => String(c[0])),
    ].join("\n");
    expect(allLogs).not.toContain(secretKey);
    expect(allLogs).toContain("/v1/send/:key");
  });

  it("管理 API 全量更新与删除闭环（Webhook 更新保留原 secret、Key/Rule/Template 改删）", async () => {
    // Webhook create with secret, then update without secret -> secret preserved
    await dispatch(
      new Request("https://example.com/v1/admin/targets", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "wh-keep",
          name: "Webhook V1",
          provider: "webhook",
          config: { url: "https://hooks.example.com/v1", secret: "whsec_keep_me" },
          is_default: true,
        }),
      }),
    );
    const updateWh = await dispatch(
      new Request("https://example.com/v1/admin/targets/wh-keep", {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({
          name: "Webhook V2",
          provider: "webhook",
          config: { url: "https://hooks.example.com/v2", method: "PUT" },
        }),
      }),
    );
    expect(updateWh.status).toBe(200);
    const updateWhJson = (await updateWh.json()) as {
      target: { name: string; has_secret: boolean; config: { secret?: string; method: string } };
    };
    expect(updateWhJson.target.name).toBe("Webhook V2");
    expect(updateWhJson.target.has_secret).toBe(true);
    expect(updateWhJson.target.config.secret).toBeUndefined();
    expect(updateWhJson.target.config.method).toBe("PUT");

    // Key PATCH & DELETE
    const kRes = await dispatch(
      new Request("https://example.com/v1/admin/keys", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "k1" }),
      }),
    );
    const { key } = (await kRes.json()) as { key: { id: string } };
    const kPatch = await dispatch(
      new Request(`https://example.com/v1/admin/keys/${key.id}`, {
        method: "PATCH",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "k1-updated", allow_url_push: true, enabled: false }),
      }),
    );
    expect(kPatch.status).toBe(200);
    expect(await kPatch.json()).toMatchObject({
      ok: true,
      key: { name: "k1-updated", allow_url_push: true, enabled: false },
    });
    const kDel = await dispatch(
      new Request(`https://example.com/v1/admin/keys/${key.id}`, {
        method: "DELETE",
        headers: adminHeaders(),
      }),
    );
    expect(kDel.status).toBe(200);

    // Rule PUT & DELETE
    const rRes = await dispatch(
      new Request("https://example.com/v1/admin/rules", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "r1", target_slugs: ["wh-keep"] }),
      }),
    );
    const { rule } = (await rRes.json()) as { rule: { id: string } };
    const rPut = await dispatch(
      new Request(`https://example.com/v1/admin/rules/${rule.id}`, {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({ name: "r1-v2", priority: 5, target_slugs: ["wh-keep"] }),
      }),
    );
    expect(rPut.status).toBe(200);
    expect(await rPut.json()).toMatchObject({ ok: true, rule: { name: "r1-v2", priority: 5 } });
    const rDel = await dispatch(
      new Request(`https://example.com/v1/admin/rules/${rule.id}`, {
        method: "DELETE",
        headers: adminHeaders(),
      }),
    );
    expect(rDel.status).toBe(200);

    // Template PUT & DELETE
    await dispatch(
      new Request("https://example.com/v1/admin/templates", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: "tpl-a",
          name: "T1",
          title_template: "Hi",
          message_template: "Body",
        }),
      }),
    );
    const tPut = await dispatch(
      new Request("https://example.com/v1/admin/templates/tpl-a", {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({
          name: "T2",
          default_level: "error",
          title_template: "Alert {{x}}",
          message_template: "Msg {{x}}",
        }),
      }),
    );
    expect(tPut.status).toBe(200);
    expect(await tPut.json()).toMatchObject({
      ok: true,
      template: { name: "T2", default_level: "error" },
    });
    const tDel = await dispatch(
      new Request("https://example.com/v1/admin/templates/tpl-a", {
        method: "DELETE",
        headers: adminHeaders(),
      }),
    );
    expect(tDel.status).toBe(200);
  });

  it("空 D1 数据库在首次请求时自动运行幂等迁移并初始化默认配置", async () => {
    await env.DB.batch([
      env.DB.prepare("DROP TABLE IF EXISTS admin_sessions"),
      env.DB.prepare("DROP TABLE IF EXISTS admin_users"),
      env.DB.prepare("DROP TABLE IF EXISTS deliveries"),
      env.DB.prepare("DROP TABLE IF EXISTS discovered_projects"),
      env.DB.prepare("DROP TABLE IF EXISTS routing_rules"),
      env.DB.prepare("DROP TABLE IF EXISTS templates"),
      env.DB.prepare("DROP TABLE IF EXISTS api_keys"),
      env.DB.prepare("DROP TABLE IF EXISTS targets"),
      env.DB.prepare("DROP TABLE IF EXISTS settings"),
      env.DB.prepare("DROP TABLE IF EXISTS _notifyhub_migrations"),
    ]);
    resetSchemaCache();

    // First request hits a completely blank D1 database -> auto-migrates cleanly!
    const ovRes = await dispatch(
      new Request("https://example.com/v1/admin/overview", { headers: adminHeaders() }),
    );
    expect(ovRes.status).toBe(200);
    const ovJson = (await ovRes.json()) as { ok: boolean; counts: { targets: number } };
    expect(ovJson.ok).toBe(true);
    expect(ovJson.counts.targets).toBe(0);

    // Default settings are seeded automatically
    const stRes = await dispatch(
      new Request("https://example.com/v1/admin/settings", { headers: adminHeaders() }),
    );
    expect(stRes.status).toBe(200);
    const stJson = (await stRes.json()) as { settings: { rate_limit: { limit: number } } };
    expect(stJson.settings.rate_limit.limit).toBe(60);

    // Migration versions recorded in _notifyhub_migrations
    const migRows = await env.DB.prepare(
      "SELECT version, name FROM _notifyhub_migrations ORDER BY version ASC",
    ).all<{ version: number; name: string }>();
    expect(migRows.results).toEqual([
      { version: 1, name: "0001_init_v1" },
      { version: 2, name: "0002_admin_auth" },
    ]);
  });
});
