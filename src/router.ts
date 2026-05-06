import type {
  AppEnv,
  AuthContext,
  ChannelCommand,
  ChannelCommandResult,
  ChannelConfig,
  ChannelResolution,
  NotifyPayload,
  NotifyLevel,
  Result,
} from "./types";
import { notifyLevels } from "./validator";

function fail<T>(error: string, code = 400): Result<T> {
  return { ok: false, error, code };
}

function isNotifyLevel(value: unknown): value is NotifyLevel {
  return typeof value === "string" && notifyLevels().includes(value as NotifyLevel);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function normalizeChannelConfig(value: unknown): ChannelConfig | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as {
    chat_id?: unknown;
    name?: unknown;
    allowed_levels?: unknown;
    token_ids?: unknown;
  };

  if (typeof candidate.chat_id !== "string" || candidate.chat_id.length === 0) {
    return null;
  }

  if (typeof candidate.name !== "string" || candidate.name.length === 0) {
    return null;
  }

  if (!Array.isArray(candidate.allowed_levels) || !candidate.allowed_levels.every((entry) => isNotifyLevel(entry))) {
    return null;
  }

  if (!isStringArray(candidate.token_ids)) {
    return null;
  }

  return {
    chat_id: candidate.chat_id,
    name: candidate.name,
    allowed_levels: candidate.allowed_levels,
    token_ids: candidate.token_ids,
  };
}

async function readChannelConfig(
  env: AppEnv,
  channel: string,
): Promise<Result<ChannelConfig>> {
  try {
    const value = await env.NOTIFY_KV.get(`channel:${channel}`, "json");
    const config = normalizeChannelConfig(value);

    if (config === null) {
      return fail("channel_not_found", 403);
    }

    return {
      ok: true,
      value: config,
    };
  } catch {
    return fail("kv_read_failed", 500);
  }
}

export async function resolveChannel(
  env: AppEnv,
  payload: NotifyPayload,
  auth: AuthContext,
): Promise<Result<ChannelResolution>> {
  const channelResult = await readChannelConfig(env, payload.channel);

  if (!channelResult.ok) {
    return channelResult;
  }

  const config = channelResult.value;

  if (auth.method === "bearer") {
    if (!auth.channels?.includes(payload.channel)) {
      return fail("forbidden_channel", 403);
    }

    if (config.token_ids.length > 0 && auth.tokenId !== undefined && !config.token_ids.includes(auth.tokenId)) {
      return fail("forbidden_channel", 403);
    }
  }

  return {
    ok: true,
    value: {
      chatId: config.chat_id,
      config,
      filtered: !config.allowed_levels.includes(payload.level),
    },
  };
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}

export async function applyChannelCommand(
  env: AppEnv,
  command: ChannelCommand,
): Promise<Result<ChannelCommandResult>> {
  try {
    if (command.action === "delete") {
      await env.NOTIFY_KV.delete(`channel:${command.channel}`);
      return {
        ok: true,
        value: {
          action: "delete",
          channel: command.channel,
        },
      };
    }

    const allowedLevels = dedupe(command.allowed_levels ?? notifyLevels()) as NotifyLevel[];
    const tokenIds = dedupe(command.token_ids ?? []);

    const config: ChannelConfig = {
      chat_id: command.chat_id,
      name: command.name,
      allowed_levels: allowedLevels,
      token_ids: tokenIds,
    };

    await env.NOTIFY_KV.put(`channel:${command.channel}`, JSON.stringify(config));

    return {
      ok: true,
      value: {
        action: "upsert",
        channel: command.channel,
      },
    };
  } catch {
    return fail("kv_write_failed", 500);
  }
}
