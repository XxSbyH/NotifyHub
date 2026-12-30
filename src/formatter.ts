import type { MetadataValue, NormalizedNotifyPayload, NotifyLevel } from "./types";

export const TELEGRAM_MAX_LENGTH = 4096;

const LEVEL_EMOJI: Record<NotifyLevel, string> = {
  debug: "🔍",
  info: "ℹ️",
  success: "✅",
  warning: "⚠️",
  error: "🔴",
  critical: "🚨",
};

const METADATA_EMOJI: Record<string, string> = {
  project: "🏷",
  commit: "🔖",
  host: "🖥",
  env: "🌐",
  tags: "🏷",
  time: "⏰",
};

const MARKDOWN_V2_PATTERN = /[\\_*[\]()~`>#+\-=|{}.!]/g;
const TRUNCATION_NOTICE = "\n… (消息过长已截断)";

const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;

function formatUtc8Timestamp(now: Date): string {
  const shifted = new Date(now.getTime() + UTC8_OFFSET_MS);
  const pad = (value: number): string => value.toString().padStart(2, "0");
  return (
    [
      shifted.getUTCFullYear(),
      pad(shifted.getUTCMonth() + 1),
      pad(shifted.getUTCDate()),
    ].join("-") +
    " " +
    [
      pad(shifted.getUTCHours()),
      pad(shifted.getUTCMinutes()),
      pad(shifted.getUTCSeconds()),
    ].join(":") +
    " UTC+8"
  );
}

function escapeCodeSpan(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/`/g, "\\`");
}

function escapeMarkdownV2Url(url: string): string {
  return url.replace(/\\/g, "\\\\").replace(/\)/g, "\\)");
}

function metadataEmoji(key: string): string {
  return METADATA_EMOJI[key] ?? "•";
}

export function safeSliceCodeUnits(text: string, maxLength: number): string {
  if (maxLength <= 0) {
    return "";
  }
  if (text.length <= maxLength) {
    return text;
  }
  let end = maxLength;
  const code = text.charCodeAt(end - 1);
  // Avoid splitting a UTF-16 high surrogate pair
  if (code >= 0xd800 && code <= 0xdbff) {
    end -= 1;
  }
  return text.slice(0, Math.max(0, end));
}

function buildMetadataRecord(
  payload: NormalizedNotifyPayload,
  now: Date,
): Record<string, MetadataValue> {
  const combined: Record<string, MetadataValue> = {};
  if (payload.project) {
    combined.project = payload.project;
  }
  for (const [key, value] of Object.entries(payload.metadata)) {
    if (key === "project" && payload.project) {
      continue;
    }
    combined[key] = value;
  }
  if (payload.tags.length > 0 && combined.tags === undefined) {
    combined.tags = payload.tags.join(", ");
  }
  combined.time = formatUtc8Timestamp(now);
  return combined;
}

export function escapeMarkdownV2(text: string): string {
  return text.replace(MARKDOWN_V2_PATTERN, "\\$&");
}

function fitEscapedMessage(rawMessage: string, maxEscapedLength: number): string {
  const fullEscaped = escapeMarkdownV2(rawMessage);
  if (fullEscaped.length <= maxEscapedLength) {
    return fullEscaped;
  }

  const suffix = escapeMarkdownV2(TRUNCATION_NOTICE);
  const budget = maxEscapedLength - suffix.length;
  if (budget <= 0) {
    return safeSliceCodeUnits(suffix, maxEscapedLength);
  }

  let low = 0;
  let high = rawMessage.length;
  let best = "";

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidateRaw = safeSliceCodeUnits(rawMessage, mid);
    const candidateEscaped = escapeMarkdownV2(candidateRaw);
    if (candidateEscaped.length <= budget) {
      best = candidateEscaped;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return `${best}${suffix}`;
}

export function formatTelegramMessage(
  payload: NormalizedNotifyPayload,
  now: Date = new Date(),
): string {
  const header = `${LEVEL_EMOJI[payload.level]} *${escapeMarkdownV2(payload.title)}*`;
  const metadata = buildMetadataRecord(payload, now);

  const footerLines: string[] = [];
  if (payload.link) {
    footerLines.push(
      `🔗 [${escapeMarkdownV2(payload.link.text)}](${escapeMarkdownV2Url(payload.link.url)})`,
    );
    footerLines.push("");
  }
  footerLines.push("━━━━━━━━━━━━━━━━");
  for (const [key, value] of Object.entries(metadata)) {
    footerLines.push(
      `${metadataEmoji(key)} ${escapeMarkdownV2(key)}: \`${escapeCodeSpan(String(value))}\``,
    );
  }

  let footer = footerLines.join("\n");
  const overhead = header.length + footer.length + 4; // two "\n\n"
  let bodyBudget = TELEGRAM_MAX_LENGTH - overhead;

  if (bodyBudget < 64) {
    // Extremely large metadata: trim footer to keep message readable
    const minimalFooter = `━━━━━━━━━━━━━━━━\n⏰ time: \`${formatUtc8Timestamp(now)}\``;
    footer = minimalFooter;
    bodyBudget = Math.max(0, TELEGRAM_MAX_LENGTH - header.length - footer.length - 4);
  }

  const body = fitEscapedMessage(payload.message, bodyBudget);
  return `${header}\n\n${body}\n\n${footer}`;
}

export function formatPlainTextMessage(
  payload: NormalizedNotifyPayload,
  now: Date = new Date(),
): string {
  const header = `${LEVEL_EMOJI[payload.level]} ${payload.title}`;
  const metadata = buildMetadataRecord(payload, now);

  const footerLines: string[] = [];
  if (payload.link) {
    footerLines.push(`🔗 ${payload.link.text}: ${payload.link.url}`);
    footerLines.push("");
  }
  footerLines.push("----------------");
  for (const [key, value] of Object.entries(metadata)) {
    footerLines.push(`${metadataEmoji(key)} ${key}: ${String(value)}`);
  }

  let footer = footerLines.join("\n");
  let bodyBudget = TELEGRAM_MAX_LENGTH - header.length - footer.length - 4;
  if (bodyBudget < 64) {
    footer = `----------------\n⏰ time: ${formatUtc8Timestamp(now)}`;
    bodyBudget = Math.max(0, TELEGRAM_MAX_LENGTH - header.length - footer.length - 4);
  }

  let body = payload.message;
  if (body.length > bodyBudget) {
    const allowed = Math.max(0, bodyBudget - TRUNCATION_NOTICE.length);
    body = `${safeSliceCodeUnits(body, allowed)}${TRUNCATION_NOTICE}`;
  }

  return `${header}\n\n${body}\n\n${footer}`;
}
