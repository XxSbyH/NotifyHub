import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDedupWindow, enqueueRetryJob } from "../src/state-do";
import { queryDeliveries } from "../src/store";
import { setupDatabase } from "./helpers";

describe("NotifyStateDO alarms & cleanup", () => {
  beforeEach(async () => {
    await setupDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("去重窗口到期后通过 Alarm 自动下发告警折叠汇总并记录 D1 审计", async () => {
    const slug = `dedup-${crypto.randomUUID().slice(0, 6)}`;
    const dedupInput = {
      dedupId: `${slug}:disk-full`,
      dedupKey: "disk-full",
      targetSlug: slug,
      provider: "telegram" as const,
      targetConfig: { chat_id: "-100777" },
      project: "storage-node",
      level: "warning" as const,
      windowSeconds: 1,
      emitSummary: true,
    };

    const r1 = await checkDedupWindow(env, dedupInput);
    const r2 = await checkDedupWindow(env, dedupInput);
    const r3 = await checkDedupWindow(env, dedupInput);
    expect(r1).toEqual({ deduplicated: false, suppressedCount: 0 });
    expect(r2).toEqual({ deduplicated: true, suppressedCount: 1 });
    expect(r3).toEqual({ deduplicated: true, suppressedCount: 2 });

    let capturedText = "";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { text: string; disable_notification: boolean };
      capturedText = body.text;
      expect(body.disable_notification).toBe(true);
      return new Response(JSON.stringify({ ok: true, result: { message_id: 888 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 1150));
    const stub = env.NOTIFY_STATE.get(env.NOTIFY_STATE.idFromName(`target:${slug}`));
    // Trigger alarm if Miniflare's background timer hasn't fired it yet
    await runDurableObjectAlarm(stub);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(capturedText).toContain("告警折叠汇总");
    expect(capturedText).toContain("共触发 3 次");
    expect(capturedText).toContain("已自动抑制 2 次");

    // No stray alarm should remain scheduled
    expect(await runDurableObjectAlarm(stub)).toBe(false);

    const logs = await queryDeliveries(env.DB, {
      target: slug,
      limit: 10,
      offset: 0,
    });
    expect(logs.ok).toBe(true);
    if (logs.ok) {
      expect(logs.value.items).toContainEqual(
        expect.objectContaining({
          auth_method: "do_alarm",
          outcome: "sent",
          external_message_id: "888",
        }),
      );
    }
  });

  it("去重窗口过期后新请求开启新窗口且折叠汇总仅发送一次不丢失", async () => {
    const slug = `flush-${crypto.randomUUID().slice(0, 6)}`;
    const dedupInput = {
      dedupId: `${slug}:oom-kill`,
      dedupKey: "oom-kill",
      targetSlug: slug,
      provider: "telegram" as const,
      targetConfig: { chat_id: "-100778" },
      project: "worker-pool",
      level: "error" as const,
      windowSeconds: 1,
      emitSummary: true,
    };

    await checkDedupWindow(env, dedupInput);
    await checkDedupWindow(env, dedupInput);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      return new Response(JSON.stringify({ ok: true, result: { message_id: 889 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 1150));

    // New request arrives after window expired -> opens new window & guarantees summary sent exactly once
    const nextWindow = await checkDedupWindow(env, dedupInput);
    expect(nextWindow).toEqual({ deduplicated: false, suppressedCount: 0 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("DO 异步重试耗尽全部延迟序列后删除任务并落盘 outcome=failed", async () => {
    const slug = `exhaust-${crypto.randomUUID().slice(0, 6)}`;
    const queued = await enqueueRetryJob(env, {
      requestId: "req-exhaust-1",
      project: "billing",
      targetSlug: slug,
      provider: "telegram",
      targetConfig: { chat_id: "-100779" },
      payload: {
        project: "billing",
        level: "critical",
        title: "Outage",
        message: "down",
        tags: [],
        metadata: {},
      },
      silent: false,
      authMethod: "bearer",
      delaysSeconds: [1],
    });
    expect(queued).toBe(true);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      return new Response("down", { status: 503 });
    });

    await new Promise((resolve) => setTimeout(resolve, 1150));
    const stub = env.NOTIFY_STATE.get(env.NOTIFY_STATE.idFromName(`target:${slug}`));
    await runDurableObjectAlarm(stub);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Job must be deleted -> no further alarm scheduled
    expect(await runDurableObjectAlarm(stub)).toBe(false);

    const logs = await queryDeliveries(env.DB, {
      target: slug,
      limit: 10,
      offset: 0,
    });
    expect(logs.ok).toBe(true);
    if (logs.ok) {
      expect(logs.value.items).toContainEqual(
        expect.objectContaining({
          request_id: "req-exhaust-1",
          auth_method: "do_alarm",
          outcome: "failed",
          retry_count: 1,
          error_code: "telegram_request_failed",
        }),
      );
    }
  });
});
