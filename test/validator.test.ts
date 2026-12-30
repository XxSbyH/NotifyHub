import { describe, expect, it } from "vitest";
import {
  parseDeliveryQuery,
  validateApiKeyCreateInput,
  validateNotifyInput,
  validatePlainTextNotifyInput,
  validateRoutingRuleInput,
  validateSettingsPatch,
  validateTargetInput,
  validateTemplateInput,
} from "../src/validator";

describe("validator", () => {
  it("支持零绑定极简通知输入并兼容 text/content 别名", () => {
    const minimal = validateNotifyInput({ message: "hello" });
    expect(minimal.ok).toBe(true);
    if (minimal.ok) {
      expect(minimal.value.message).toBe("hello");
      expect(minimal.value.target).toBeUndefined();
      expect(minimal.value.level).toBeUndefined();
    }

    const alias = validateNotifyInput({ content: "via content", channel: "deploy-prod" });
    expect(alias.ok).toBe(true);
    if (alias.ok) {
      expect(alias.value.message).toBe("via content");
      expect(alias.value.target).toBe("deploy-prod");
    }
  });

  it("拒绝非法 link 协议、超范围 dedup_ttl 与非法 level", () => {
    expect(
      validateNotifyInput({
        message: "hi",
        link: { text: "bad", url: "javascript:alert(1)" },
      }),
    ).toEqual({ ok: false, error: "invalid_link", code: 400 });

    expect(
      validateNotifyInput({ message: "hi", dedup_ttl: 5 }),
    ).toEqual({ ok: false, error: "invalid_dedup_ttl", code: 400 });

    expect(
      validateNotifyInput({ message: "hi", level: "panic" }),
    ).toEqual({ ok: false, error: "invalid_level", code: 400 });
  });

  it("正确解析纯文本管道输入与 Query 参数", () => {
    const url = new URL(
      "https://example.com/v1/notify?project=cron-backup&level=warning&tags=prod,db&silent=true&dedup_key=bk1&dedup_ttl=120",
    );
    const res = validatePlainTextNotifyInput("磁盘超过 90%", url);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.project).toBe("cron-backup");
      expect(res.value.level).toBe("warning");
      expect(res.value.tags).toEqual(["prod", "db"]);
      expect(res.value.silent).toBe(true);
      expect(res.value.dedupKey).toBe("bk1");
      expect(res.value.dedupTtl).toBe(120);
      expect(res.value.message).toBe("磁盘超过 90%");
    }
  });

  it("Webhook 目标配置严格阻断 SSRF 内网、IPv4 映射、尾点与保留段，并放行 fc/fd 开头的正常域名", () => {
    for (const blockedUrl of [
      "http://127.0.0.1:8080/hook",
      "http://localhost/hook",
      "http://localhost./hook",
      "http://sub.localhost/hook",
      "http://169.254.169.254/latest/meta-data",
      "http://192.168.1.10/hook",
      "http://10.0.0.5/hook",
      "http://100.64.0.1/hook",
      "http://172.16.0.1/hook",
      "http://[::1]/hook",
      "http://[::]/hook",
      "http://[::ffff:127.0.0.1]/hook",
      "http://[::ffff:169.254.169.254]/latest/meta-data",
      "http://[64:ff9b::127.0.0.1]/hook",
      "http://[fe80::1]/hook",
      "http://[febf::1]/hook",
      "http://[fc00::1]/hook",
      "http://[fd12:3456::1]/hook",
    ]) {
      const res = validateTargetInput({
        slug: "wh-bad",
        name: "Bad Hook",
        provider: "webhook",
        config: { url: blockedUrl },
      });
      expect(res, `expected blocked: ${blockedUrl}`).toEqual({
        ok: false,
        error: "webhook_url_blocked",
        code: 400,
      });
    }

    for (const allowedUrl of [
      "https://hooks.example.com/notify",
      "https://fcm.googleapis.com/fcm/send",
      "https://fc2.com/webhook",
      "https://fd.example.org/events",
    ]) {
      const okRes = validateTargetInput({
        slug: "wh-ok",
        name: "Good Hook",
        provider: "webhook",
        config: { url: allowedUrl, secret: "whsec_123" },
      });
      expect(okRes.ok, `expected allowed: ${allowedUrl}`).toBe(true);
    }
  });

  it("校验 API Key、路由规则、模板、设置与日志查询参数", () => {
    expect(
      validateApiKeyCreateInput({
        name: "Universal",
        allowed_targets: ["*"],
        allow_url_push: true,
      }).ok,
    ).toBe(true);

    expect(
      validateRoutingRuleInput({
        name: "Prod Errors",
        match_project: "prod-*",
        match_levels: ["error", "critical"],
        target_slugs: ["default", "ops"],
      }).ok,
    ).toBe(true);

    expect(
      validateTemplateInput({
        slug: "deploy_ok",
        name: "Deploy",
        title_template: "{{project}} done",
        message_template: "commit {{commit}}",
      }).ok,
    ).toBe(true);

    expect(
      validateSettingsPatch({
        quiet_hours: {
          enabled: true,
          start: "23:00",
          end: "08:00",
          timezone_offset_minutes: 480,
          bypass_levels: ["error", "critical"],
        },
      }).ok,
    ).toBe(true);

    expect(
      parseDeliveryQuery(new URL("https://example.com/v1/admin/deliveries?limit=500")).ok,
    ).toBe(false);
  });
});
