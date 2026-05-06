import { describe, expect, it } from "vitest";
import { escapeMarkdownV2, formatTelegramMessage } from "../src/formatter";

describe("formatter", () => {
  it("正确转义 MarkdownV2 特殊字符", () => {
    expect(escapeMarkdownV2("_*[]()~`>#+-=|{}.!")).toBe(
      "\\_\\*\\[\\]\\(\\)\\~\\`\\>\\#\\+\\-\\=\\|\\{\\}\\.\\!",
    );
  });

  it("按规范拼装 Telegram 消息内容", () => {
    const message = formatTelegramMessage(
      {
        channel: "deploy-prod",
        level: "error",
        title: "部署失败",
        message: "main.go 编译错误: undefined(config.Load)!",
        metadata: {
          project: "api-gateway",
          commit: "a3f9c12",
          host: "build-server-01",
        },
      },
      new Date("2025-01-15T14:23:01.000Z"),
    );

    expect(message).toContain("🔴 *部署失败*");
    expect(message).toContain("main\\.go 编译错误: undefined\\(config\\.Load\\)\\!");
    expect(message).toContain("🏷 project: `api-gateway`");
    expect(message).toContain("🔖 commit: `a3f9c12`");
    expect(message).toContain("🖥 host: `build-server-01`");
    expect(message).toContain("⏰ time: `2025-01-15 14:23:01 UTC`");
  });
});
