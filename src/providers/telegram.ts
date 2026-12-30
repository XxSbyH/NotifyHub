import { formatPlainTextMessage, formatTelegramMessage } from "../formatter";
import type { Result, TelegramTargetConfig } from "../types";
import type { NotificationProvider, ProviderSendInput, ProviderSendResult } from "./types";

interface TelegramApiResponse {
  ok?: boolean;
  error_code?: number;
  description?: string;
  result?: {
    message_id?: number;
  };
  parameters?: {
    retry_after?: number;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function callTelegramSend(
  botToken: string,
  body: Record<string, unknown>,
): Promise<{ httpStatus: number; data: TelegramApiResponse | null }> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify(body),
  });

  let data: TelegramApiResponse | null = null;
  try {
    const parsed: unknown = await response.json();
    if (isRecord(parsed)) {
      data = parsed as TelegramApiResponse;
    }
  } catch {
    data = null;
  }

  return { httpStatus: response.status, data };
}

function buildTelegramBody(
  config: TelegramTargetConfig,
  text: string,
  silent: boolean,
  parseMode?: "MarkdownV2",
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    chat_id: config.chat_id,
    text,
    disable_web_page_preview: true,
    disable_notification: silent,
  };
  if (parseMode) {
    body.parse_mode = parseMode;
  }
  if (config.thread_id !== undefined) {
    body.message_thread_id = config.thread_id;
  }
  return body;
}

export const telegramProvider: NotificationProvider = {
  type: "telegram",

  validateConfig(config: unknown): Result<TelegramTargetConfig> {
    if (!isRecord(config)) {
      return { ok: false, error: "invalid_target_config", code: 400 };
    }

    const { chat_id, thread_id } = config;
    if (typeof chat_id !== "string" || chat_id.trim().length === 0 || chat_id.length > 64) {
      return { ok: false, error: "invalid_chat_id", code: 400 };
    }

    if (
      thread_id !== undefined &&
      (typeof thread_id !== "number" || !Number.isInteger(thread_id) || thread_id <= 0)
    ) {
      return { ok: false, error: "invalid_thread_id", code: 400 };
    }

    return {
      ok: true,
      value: {
        chat_id: chat_id.trim(),
        thread_id,
      },
    };
  },

  async send(input: ProviderSendInput): Promise<ProviderSendResult> {
    const config = input.target.config as TelegramTargetConfig;
    const botToken = input.env.BOT_TOKEN;
    if (!botToken) {
      return {
        ok: false,
        retryable: false,
        errorCode: "bot_token_missing",
        statusCode: 500,
      };
    }

    const markdownText = formatTelegramMessage(input.payload);

    const attemptSend = async (
      text: string,
      parseMode?: "MarkdownV2",
    ): Promise<{ httpStatus: number; data: TelegramApiResponse | null } | null> => {
      try {
        return await callTelegramSend(
          botToken,
          buildTelegramBody(config, text, input.silent, parseMode),
        );
      } catch {
        return null;
      }
    };

    let res = await attemptSend(markdownText, "MarkdownV2");

    // Micro-retry once on short 429 retry_after (<= 2s)
    if (
      res !== null &&
      res.httpStatus === 429 &&
      typeof res.data?.parameters?.retry_after === "number" &&
      res.data.parameters.retry_after > 0 &&
      res.data.parameters.retry_after <= 2
    ) {
      await sleep(res.data.parameters.retry_after * 1000);
      res = await attemptSend(markdownText, "MarkdownV2");
    }

    if (res === null) {
      return {
        ok: false,
        retryable: true,
        errorCode: "telegram_network_error",
        statusCode: 502,
      };
    }

    if (
      res.httpStatus >= 200 &&
      res.httpStatus < 300 &&
      res.data?.ok === true &&
      typeof res.data.result?.message_id === "number"
    ) {
      return {
        ok: true,
        externalMessageId: String(res.data.result.message_id),
        fallbackPlain: false,
        statusCode: 200,
      };
    }

    // Fallback to plain text if Telegram rejected MarkdownV2 parsing with 400
    if (res.httpStatus === 400) {
      const plainText = formatPlainTextMessage(input.payload);
      const fallbackRes = await attemptSend(plainText);
      if (
        fallbackRes !== null &&
        fallbackRes.httpStatus >= 200 &&
        fallbackRes.httpStatus < 300 &&
        fallbackRes.data?.ok === true &&
        typeof fallbackRes.data.result?.message_id === "number"
      ) {
        return {
          ok: true,
          externalMessageId: String(fallbackRes.data.result.message_id),
          fallbackPlain: true,
          statusCode: 200,
        };
      }
    }

    const retryable = res.httpStatus === 429 || res.httpStatus >= 500;
    return {
      ok: false,
      retryable,
      retryAfterSeconds: res.data?.parameters?.retry_after,
      errorCode: res.httpStatus === 429 ? "telegram_rate_limited" : "telegram_request_failed",
      statusCode: 502,
    };
  },
};
