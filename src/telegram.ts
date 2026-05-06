import type { AppEnv, Result, TelegramResult } from "./types";

interface TelegramSuccessPayload {
  ok: true;
  result: {
    message_id: number;
  };
}

function fail(error: string, code = 502): Result<TelegramResult> {
  return { ok: false, error, code };
}

function isTelegramSuccessPayload(value: unknown): value is TelegramSuccessPayload {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as { ok?: unknown; result?: { message_id?: unknown } };
  return candidate.ok === true && typeof candidate.result?.message_id === "number";
}

export async function sendTelegramMessage(
  env: AppEnv,
  chatId: string,
  text: string,
): Promise<Result<TelegramResult>> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "MarkdownV2",
        disable_web_page_preview: true,
      }),
    });

    const payload: unknown = await response.json();

    if (!response.ok || !isTelegramSuccessPayload(payload)) {
      return fail("telegram_request_failed");
    }

    return {
      ok: true,
      value: {
        messageId: payload.result.message_id,
      },
    };
  } catch {
    return fail("telegram_request_failed");
  }
}
