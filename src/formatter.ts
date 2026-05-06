import type { NotifyLevel, NotifyPayload } from "./types";

const LEVEL_EMOJI: Record<NotifyLevel, string> = {
  info: "ℹ️",
  success: "✅",
  warning: "⚠️",
  error: "🔴",
};

const METADATA_EMOJI: Record<string, string> = {
  project: "🏷",
  commit: "🔖",
  host: "🖥",
  time: "⏰",
};

const MARKDOWN_V2_PATTERN = /[_*[\]()~`>#+\-=|{}.!]/g;

function utcTimestamp(now: Date): string {
  const pad = (value: number): string => value.toString().padStart(2, "0");

  return [
    now.getUTCFullYear(),
    pad(now.getUTCMonth() + 1),
    pad(now.getUTCDate()),
  ].join("-") +
    " " +
    [pad(now.getUTCHours()), pad(now.getUTCMinutes()), pad(now.getUTCSeconds())].join(":") +
    " UTC";
}

function escapeCodeSpan(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/`/g, "\\`");
}

function metadataEmoji(key: string): string {
  return METADATA_EMOJI[key] ?? "•";
}

export function escapeMarkdownV2(text: string): string {
  return text.replace(MARKDOWN_V2_PATTERN, "\\$&");
}

export function formatTelegramMessage(
  payload: NotifyPayload,
  now: Date = new Date(),
): string {
  const metadataEntries = Object.entries({
    ...payload.metadata,
    time: utcTimestamp(now),
  });

  const metadataBlock = metadataEntries.map(([key, value]) => {
    return `${metadataEmoji(key)} ${escapeMarkdownV2(key)}: \`${escapeCodeSpan(String(value))}\``;
  });

  return [
    `${LEVEL_EMOJI[payload.level]} *${escapeMarkdownV2(payload.title)}*`,
    "",
    escapeMarkdownV2(payload.message),
    "",
    "━━━━━━━━━━━━━━━━",
    ...metadataBlock,
  ].join("\n");
}
