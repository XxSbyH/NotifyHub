import type {
  ChannelCommand,
  ChannelDeleteRequest,
  ChannelUpsertRequest,
  MetadataValue,
  NotifyLevel,
  NotifyPayload,
  Result,
} from "./types";

const CHANNEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const LEVELS: NotifyLevel[] = ["info", "warning", "error", "success"];

function fail<T>(error: string, code = 400): Result<T> {
  return { ok: false, error, code };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNotifyLevel(value: unknown): value is NotifyLevel {
  return typeof value === "string" && LEVELS.includes(value as NotifyLevel);
}

function validateChannelName(channel: unknown): channel is string {
  return typeof channel === "string" && CHANNEL_PATTERN.test(channel);
}

function validateMetadataValue(value: unknown): value is MetadataValue {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

export function notifyLevels(): NotifyLevel[] {
  return [...LEVELS];
}

export function validateNotifyPayload(input: unknown): Result<NotifyPayload> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  const { channel, level, title, message, metadata } = input;

  if (!validateChannelName(channel)) {
    return fail("invalid_channel");
  }

  if (!isNotifyLevel(level)) {
    return fail("invalid_level");
  }

  if (typeof title !== "string" || title.length === 0 || title.length > 100) {
    return fail("invalid_title");
  }

  if (typeof message !== "string" || message.length === 0 || message.length > 4000) {
    return fail("invalid_message");
  }

  if (metadata === undefined) {
    return {
      ok: true,
      value: { channel, level, title, message, metadata: {} },
    };
  }

  if (!isRecord(metadata)) {
    return fail("invalid_metadata");
  }

  const normalizedMetadata: Record<string, MetadataValue> = {};

  for (const [key, value] of Object.entries(metadata)) {
    if (!validateMetadataValue(value)) {
      return fail("invalid_metadata");
    }

    normalizedMetadata[key] = value;
  }

  return {
    ok: true,
    value: {
      channel,
      level,
      title,
      message,
      metadata: normalizedMetadata,
    },
  };
}

function validateTokenIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string" && entry.length > 0);
}

function validateAllowedLevels(value: unknown): value is NotifyLevel[] {
  return Array.isArray(value) && value.every((entry) => isNotifyLevel(entry));
}

function normalizeUpsertCommand(
  raw: Record<string, unknown>,
): Result<ChannelUpsertRequest> {
  const { channel, chat_id, name, allowed_levels, token_ids } = raw;

  if (!validateChannelName(channel)) {
    return fail("invalid_channel");
  }

  if (typeof chat_id !== "string" || chat_id.length === 0) {
    return fail("invalid_chat_id");
  }

  if (typeof name !== "string" || name.length === 0 || name.length > 100) {
    return fail("invalid_name");
  }

  if (allowed_levels !== undefined && !validateAllowedLevels(allowed_levels)) {
    return fail("invalid_allowed_levels");
  }

  if (token_ids !== undefined && !validateTokenIds(token_ids)) {
    return fail("invalid_token_ids");
  }

  return {
    ok: true,
    value: {
      action: "upsert",
      channel,
      chat_id,
      name,
      allowed_levels,
      token_ids,
    },
  };
}

function normalizeDeleteCommand(
  raw: Record<string, unknown>,
): Result<ChannelDeleteRequest> {
  if (!validateChannelName(raw.channel)) {
    return fail("invalid_channel");
  }

  return {
    ok: true,
    value: {
      action: "delete",
      channel: raw.channel,
    },
  };
}

export function validateChannelCommand(input: unknown): Result<ChannelCommand> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  if (input.action === "upsert") {
    return normalizeUpsertCommand(input);
  }

  if (input.action === "delete") {
    return normalizeDeleteCommand(input);
  }

  return fail("invalid_action");
}
