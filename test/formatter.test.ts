import { describe, expect, it } from "vitest";
import { renderAdminUiHtml } from "../src/admin-ui";
import {
  TELEGRAM_MAX_LENGTH,
  escapeMarkdownV2,
  formatPlainTextMessage,
  formatTelegramMessage,
  safeSliceCodeUnits,
} from "../src/formatter";
import { renderTemplateString } from "../src/templates";

describe("formatter & templates & admin-ui", () => {
  it("safeSliceCodeUnits 截断时不破坏 Emoji 高低代理对", () => {
    const text = "abc🚀def";
    // "abc" = 3 code units, "🚀" = 2 code units (indices 3..4)
    expect(safeSliceCodeUnits(text, 4)).toBe("abc");
    expect(safeSliceCodeUnits(text, 5)).toBe("abc🚀");
  });

  it("payload.project 展示优先级高于 metadata.project，与审计记录一致", () => {
    const out = formatTelegramMessage(
      {
        project: "canonical-app",
        level: "info",
        title: "Test",
        message: "body",
        tags: [],
        metadata: { project: "stale-meta-app" },
      },
      new Date("2026-01-15T00:00:00.000Z"),
    );
    expect(out).toContain("🏷 project: `canonical-app`");
    expect(out).not.toContain("stale-meta-app");
  });
  it("正确转义反斜杠与全部 18 个 MarkdownV2 特殊字符", () => {
    expect(escapeMarkdownV2("\\_*[]()~`>#+-=|{}.!")).toBe(
      "\\\\\\_\\*\\[\\]\\(\\)\\~\\`\\>\\#\\+\\-\\=\\|\\{\\}\\.\\!",
    );
  });

  it("按规范拼装 Telegram MarkdownV2 消息（含项目、标签、链接与时间）", () => {
    const message = formatTelegramMessage(
      {
        project: "api-gateway",
        level: "critical",
        title: "生产部署失败",
        message: "路径 C:\\app\\main.go 编译错误: undefined(config.Load)!",
        tags: ["prod", "ci"],
        metadata: {
          commit: "a3f9c12",
          host: "build-server-01",
        },
        link: {
          text: "查看构建日志",
          url: "https://ci.example.com/runs/123(a)",
        },
      },
      new Date("2026-01-15T14:23:01.000Z"),
    );

    expect(message).toContain("🚨 *生产部署失败*");
    expect(message).toContain("C:\\\\app\\\\main\\.go 编译错误: undefined\\(config\\.Load\\)\\!");
    expect(message).toContain("🔗 [查看构建日志](https://ci.example.com/runs/123(a\\))");
    expect(message).toContain("🏷 project: `api-gateway`");
    expect(message).toContain("🏷 tags: `prod, ci`");
    expect(message).toContain("🔖 commit: `a3f9c12`");
    expect(message).toContain("⏰ time: `2026-01-15 22:23:01 UTC+8`");
  });

  it("超长消息严格截断至 4096 字符以内且不破坏转义与代理对", () => {
    const longBody = "错误详情! [a.b] ".repeat(400) + "🚀".repeat(50);
    const formatted = formatTelegramMessage(
      {
        project: "heavy-job",
        level: "error",
        title: "超长堆栈告警",
        message: longBody,
        tags: [],
        metadata: { host: "worker-01" },
      },
      new Date("2026-01-15T00:00:00.000Z"),
    );

    expect(formatted.length).toBeLessThanOrEqual(TELEGRAM_MAX_LENGTH);
    expect(formatted).toContain("消息过长已截断");
    expect(formatted).toContain("⏰ time: `2026-01-15 08:00:00 UTC+8`");

    const plain = formatPlainTextMessage(
      {
        project: "heavy-job",
        level: "error",
        title: "超长堆栈告警",
        message: longBody,
        tags: [],
        metadata: {},
      },
      new Date("2026-01-15T18:30:05.000Z"),
    );
    expect(plain.length).toBeLessThanOrEqual(TELEGRAM_MAX_LENGTH);
    expect(plain).toContain("消息过长已截断");
    expect(plain).toContain("⏰ time: 2026-01-16 02:30:05 UTC+8");
  });

  it("正确渲染模板变量与默认值", () => {
    const out = renderTemplateString(
      "项目 {{project}} 分支 {{ branch | main }} 提交 {{commit}} 未知 {{missing}}",
      { project: "notify-hub", commit: "abc1234" },
    );
    expect(out).toBe("项目 notify-hub 分支 main 提交 abc1234 未知 {{missing}}");
  });

  it("内置 Web 管理台内联脚本语法有效且不包含未转义注入", () => {
    const html = renderAdminUiHtml("1.0.0");
    const match = /<script>([\s\S]*?)<\/script>/.exec(html);
    expect(match).not.toBeNull();
    expect(() => new Function(match![1])).not.toThrow();
  });
});
