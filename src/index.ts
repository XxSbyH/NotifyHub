import {
  REQUEST_BODY_LIMIT_BYTES,
  authenticateRequest,
  bodySizeBytes,
  verifyAdminRequest,
} from "./auth";
import { formatTelegramMessage } from "./formatter";
import { applyChannelCommand, resolveChannel } from "./router";
import { sendTelegramMessage } from "./telegram";
import type {
  AppEnv,
  ErrorResponse,
  HealthResponse,
  NotifyLevel,
  NotifyPayload,
  RequestLogContext,
} from "./types";
import { validateChannelCommand, validateNotifyPayload } from "./validator";

interface ParseResult {
  ok: true;
  value: unknown;
}

interface ParseFailure {
  ok: false;
}

type JsonParseResult = ParseResult | ParseFailure;

function jsonResponse(body: unknown, status: number, requestId: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=UTF-8",
      "x-request-id": requestId,
    },
  });
}

function errorBody(error: string, code: number): ErrorResponse {
  return {
    ok: false,
    error,
    code,
  };
}

function logRequest(context: RequestLogContext): void {
  console.log(
    JSON.stringify({
      event: "request_complete",
      request_id: context.requestId,
      path: context.path,
      channel: context.channel ?? null,
      level: context.level ?? null,
      auth_method: context.authMethod ?? null,
      status: context.status,
      duration_ms: context.durationMs,
    }),
  );
}

function logUnhandledError(
  requestId: string,
  path: string,
  durationMs: number,
  error: unknown,
): void {
  console.error(
    JSON.stringify({
      event: "request_failed",
      request_id: requestId,
      path,
      status: 500,
      duration_ms: durationMs,
      error: "internal_error",
      error_type: error instanceof Error ? error.name : "unknown",
    }),
  );
}

function isJsonRequest(request: Request): boolean {
  const contentType = request.headers.get("content-type");
  return contentType !== null && contentType.toLowerCase().startsWith("application/json");
}

function parseJson(rawBody: string): JsonParseResult {
  try {
    return {
      ok: true,
      value: JSON.parse(rawBody),
    };
  } catch {
    return { ok: false };
  }
}

function responseWithLog(
  requestId: string,
  path: string,
  status: number,
  startedAt: number,
  body: unknown,
  details: {
    channel?: string;
    level?: NotifyLevel;
    authMethod?: "bearer" | "hmac" | "admin";
  } = {},
): Response {
  logRequest({
    requestId,
    path,
    status,
    durationMs: Date.now() - startedAt,
    channel: details.channel,
    level: details.level,
    authMethod: details.authMethod,
  });

  return jsonResponse(body, status, requestId);
}

async function readRequestBody(
  request: Request,
): Promise<string> {
  return request.text();
}

async function handleNotify(
  request: Request,
  env: AppEnv,
  requestId: string,
  path: string,
  startedAt: number,
): Promise<Response> {
  if (!isJsonRequest(request)) {
    return responseWithLog(
      requestId,
      path,
      400,
      startedAt,
      errorBody("invalid_content_type", 400),
    );
  }

  const rawBody = await readRequestBody(request);

  if (bodySizeBytes(rawBody) > REQUEST_BODY_LIMIT_BYTES) {
    return responseWithLog(
      requestId,
      path,
      413,
      startedAt,
      errorBody("payload_too_large", 413),
    );
  }

  const authResult = await authenticateRequest(request, env, rawBody);

  if (!authResult.ok) {
    return responseWithLog(
      requestId,
      path,
      authResult.code,
      startedAt,
      errorBody(authResult.error, authResult.code),
      {
        authMethod: request.headers.has("Authorization") ? "bearer" : request.headers.has("X-Signature-256") ? "hmac" : undefined,
      },
    );
  }

  const parsed = parseJson(rawBody);

  if (!parsed.ok) {
    return responseWithLog(
      requestId,
      path,
      400,
      startedAt,
      errorBody("invalid_json", 400),
      {
        authMethod: authResult.value.method,
      },
    );
  }

  const payloadResult = validateNotifyPayload(parsed.value);

  if (!payloadResult.ok) {
    return responseWithLog(
      requestId,
      path,
      payloadResult.code,
      startedAt,
      errorBody(payloadResult.error, payloadResult.code),
      {
        authMethod: authResult.value.method,
      },
    );
  }

  const payload = payloadResult.value;
  const channelResult = await resolveChannel(env, payload, authResult.value);

  if (!channelResult.ok) {
    return responseWithLog(
      requestId,
      path,
      channelResult.code,
      startedAt,
      errorBody(channelResult.error, channelResult.code),
      {
        channel: payload.channel,
        level: payload.level,
        authMethod: authResult.value.method,
      },
    );
  }

  if (channelResult.value.filtered) {
    return responseWithLog(
      requestId,
      path,
      200,
      startedAt,
      { ok: true, filtered: true },
      {
        channel: payload.channel,
        level: payload.level,
        authMethod: authResult.value.method,
      },
    );
  }

  const telegramMessage = formatTelegramMessage(payload);
  const telegramResult = await sendTelegramMessage(
    env,
    channelResult.value.chatId,
    telegramMessage,
  );

  if (!telegramResult.ok) {
    return responseWithLog(
      requestId,
      path,
      telegramResult.code,
      startedAt,
      errorBody(telegramResult.error, telegramResult.code),
      {
        channel: payload.channel,
        level: payload.level,
        authMethod: authResult.value.method,
      },
    );
  }

  return responseWithLog(
    requestId,
    path,
    200,
    startedAt,
    { ok: true, message_id: telegramResult.value.messageId },
    {
      channel: payload.channel,
      level: payload.level,
      authMethod: authResult.value.method,
    },
  );
}

async function handleChannels(
  request: Request,
  env: AppEnv,
  requestId: string,
  path: string,
  startedAt: number,
): Promise<Response> {
  const adminResult = verifyAdminRequest(request, env);

  if (!adminResult.ok) {
    return responseWithLog(
      requestId,
      path,
      adminResult.code,
      startedAt,
      errorBody(adminResult.error, adminResult.code),
      {
        authMethod: "admin",
      },
    );
  }

  if (!isJsonRequest(request)) {
    return responseWithLog(
      requestId,
      path,
      400,
      startedAt,
      errorBody("invalid_content_type", 400),
      {
        authMethod: "admin",
      },
    );
  }

  const rawBody = await readRequestBody(request);

  if (bodySizeBytes(rawBody) > REQUEST_BODY_LIMIT_BYTES) {
    return responseWithLog(
      requestId,
      path,
      413,
      startedAt,
      errorBody("payload_too_large", 413),
      {
        authMethod: "admin",
      },
    );
  }

  const parsed = parseJson(rawBody);

  if (!parsed.ok) {
    return responseWithLog(
      requestId,
      path,
      400,
      startedAt,
      errorBody("invalid_json", 400),
      {
        authMethod: "admin",
      },
    );
  }

  const commandResult = validateChannelCommand(parsed.value);

  if (!commandResult.ok) {
    return responseWithLog(
      requestId,
      path,
      commandResult.code,
      startedAt,
      errorBody(commandResult.error, commandResult.code),
      {
        authMethod: "admin",
      },
    );
  }

  const applied = await applyChannelCommand(env, commandResult.value);

  if (!applied.ok) {
    return responseWithLog(
      requestId,
      path,
      applied.code,
      startedAt,
      errorBody(applied.error, applied.code),
      {
        channel: commandResult.value.channel,
        authMethod: "admin",
      },
    );
  }

  return responseWithLog(
    requestId,
    path,
    200,
    startedAt,
    {
      ok: true,
      action: applied.value.action,
      channel: applied.value.channel,
    },
    {
      channel: applied.value.channel,
      authMethod: "admin",
    },
  );
}

function healthResponse(env: AppEnv): HealthResponse {
  return {
    status: "ok",
    version: env.VERSION ?? "dev",
  };
}

export default {
  async fetch(request, env): Promise<Response> {
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();
    const url = new URL(request.url);

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        return responseWithLog(
          requestId,
          url.pathname,
          200,
          startedAt,
          healthResponse(env),
        );
      }

      if (request.method === "POST" && url.pathname === "/notify") {
        return handleNotify(request, env, requestId, url.pathname, startedAt);
      }

      if (request.method === "POST" && url.pathname === "/channels") {
        return handleChannels(request, env, requestId, url.pathname, startedAt);
      }

      const status = url.pathname === "/notify" || url.pathname === "/channels" ? 405 : 404;
      const error = status === 405 ? "method_not_allowed" : "not_found";

      return responseWithLog(
        requestId,
        url.pathname,
        status,
        startedAt,
        errorBody(error, status),
      );
    } catch (error) {
      logUnhandledError(requestId, url.pathname, Date.now() - startedAt, error);
      return jsonResponse(errorBody("internal_error", 500), 500, requestId);
    }
  },
} satisfies ExportedHandler<AppEnv>;
