import { renderAdminUiHtml } from "./admin-ui";
import {
  ADMIN_CSRF_HEADER,
  ADMIN_SESSION_COOKIE,
  SESSION_TTL_REMEMBER_SECONDS,
  SESSION_TTL_SHORT_SECONDS,
  authenticateNotifyRequest,
  buildClearSessionCookie,
  buildSessionCookie,
  checkLoginBruteForce,
  clearLoginFailures,
  generateApiKeyMaterial,
  generateSessionMaterial,
  hashPassword,
  hashSha256Hex,
  parseCookieValue,
  readBoundedBody,
  recordLoginFailure,
  requestIp,
  runDummyPasswordCheck,
  timingSafeEqual,
  verifyAdminRequest,
  verifyAdminSessionCookie,
  verifyPassword,
} from "./auth";
import { safeSliceCodeUnits } from "./formatter";
import { sendViaProvider } from "./providers/registry";
import { resolveDeliveryRoutes } from "./routing";
import { ensureDatabaseSchema } from "./schema";
import { checkDedupWindow, enqueueRetryJob } from "./state-do";
import {
  createAdminSession,
  createApiKey,
  createRoutingRule,
  createSingleAdminUser,
  deleteAdminSessionByHash,
  deleteAdminSessionById,
  deleteAllAdminSessions,
  deleteApiKey,
  deleteRoutingRule,
  deleteTarget,
  deleteTemplate,
  getAdminUser,
  getOverviewStats,
  getSystemSettings,
  getTargetBySlug,
  getTemplateBySlug,
  insertDelivery,
  listAdminSessions,
  listApiKeys,
  listDiscoveredProjects,
  listRoutingRules,
  listTargets,
  listTemplates,
  queryDeliveries,
  recordDiscoveredProject,
  sanitizeTargetForAdmin,
  updateApiKey,
  updateRoutingRule,
  updateSingleAdminCredentials,
  updateSystemSettings,
  upsertTarget,
  upsertTemplate,
} from "./store";
import { renderTemplateString } from "./templates";
import type {
  AppEnv,
  AuthMethod,
  DeliveryTargetOutcome,
  ErrorResponse,
  HealthResponse,
  NormalizedNotifyPayload,
  NotifyInput,
  NotifyLevel,
  RequestLogContext,
  Result,
} from "./types";
import {
  isValidProject,
  parseDeliveryQuery,
  validateAdminLoginInput,
  validateAdminPasswordChangeInput,
  validateAdminResetPasswordInput,
  validateAdminSetupInput,
  validateApiKeyCreateInput,
  validateApiKeyUpdateInput,
  validateLegacyChannelCommand,
  validateNotifyInput,
  validatePlainTextNotifyInput,
  validateRoutingRuleInput,
  validateSettingsPatch,
  validateTargetInput,
  validateTemplateInput,
} from "./validator";
import { API_VERSION, APP_VERSION, SCHEMA_VERSION } from "./version";

export { NotifyStateDO } from "./state-do";

function currentVersion(env: AppEnv): string {
  return env.VERSION ?? APP_VERSION;
}

function commonHeaders(requestId: string, env: AppEnv): Record<string, string> {
  return {
    "x-request-id": requestId,
    "x-notifyhub-version": currentVersion(env),
    "x-api-version": API_VERSION,
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  requestId: string,
  env: AppEnv,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...commonHeaders(requestId, env),
      "content-type": "application/json; charset=UTF-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function htmlResponse(html: string, requestId: string, env: AppEnv): Response {
  return new Response(html, {
    status: 200,
    headers: {
      ...commonHeaders(requestId, env),
      "content-type": "text/html; charset=UTF-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
}

function errorBody(error: string, code: number): ErrorResponse {
  return { ok: false, error, code };
}

function sanitizePathForLog(pathname: string): string {
  if (pathname === "/v1/send" || pathname.startsWith("/v1/send/")) {
    return "/v1/send/:key";
  }
  return pathname;
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function logRequest(context: RequestLogContext): void {
  console.log(
    JSON.stringify({
      event: "request_complete",
      request_id: context.requestId,
      path: sanitizePathForLog(context.path),
      project: context.project ?? null,
      target: context.target ?? null,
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
      path: sanitizePathForLog(path),
      status: 500,
      duration_ms: durationMs,
      error: "internal_error",
      error_type: error instanceof Error ? error.name : "unknown",
    }),
  );
}

function responseWithLog(
  requestId: string,
  env: AppEnv,
  path: string,
  status: number,
  startedAt: number,
  body: unknown,
  details: {
    target?: string;
    project?: string;
    level?: NotifyLevel;
    authMethod?: AuthMethod | "admin";
    extraHeaders?: Record<string, string>;
  } = {},
): Response {
  logRequest({
    requestId,
    path,
    status,
    durationMs: Date.now() - startedAt,
    target: details.target,
    project: details.project,
    level: details.level,
    authMethod: details.authMethod,
  });

  return jsonResponse(body, status, requestId, env, details.extraHeaders);
}

function isJsonContentType(request: Request): boolean {
  const ct = request.headers.get("content-type");
  return ct !== null && ct.toLowerCase().startsWith("application/json");
}

function isPlainTextContentType(request: Request): boolean {
  const ct = request.headers.get("content-type");
  return ct !== null && ct.toLowerCase().startsWith("text/plain");
}

function parseJsonSafe(rawBody: string): Result<unknown> {
  try {
    return { ok: true, value: JSON.parse(rawBody) };
  } catch {
    return { ok: false, error: "invalid_json", code: 400 };
  }
}

async function readAndParseAdminJson(request: Request): Promise<Result<unknown>> {
  if (!isJsonContentType(request)) {
    return { ok: false, error: "invalid_content_type", code: 400 };
  }
  const bodyRes = await readBoundedBody(request);
  if (!bodyRes.ok) {
    return bodyRes;
  }
  return parseJsonSafe(bodyRes.value);
}

function parseMessageIdForResponse(externalId: string | undefined): string | number | undefined {
  if (externalId === undefined) {
    return undefined;
  }
  if (/^\d+$/.test(externalId)) {
    return Number(externalId);
  }
  return externalId;
}

async function resolveNormalizedPayload(
  env: AppEnv,
  input: NotifyInput,
  defaultProject?: string,
): Promise<Result<NormalizedNotifyPayload>> {
  const metaProject =
    typeof input.metadata.project === "string" && isValidProject(input.metadata.project)
      ? input.metadata.project
      : undefined;
  const project = input.project ?? defaultProject ?? metaProject;

  let level: NotifyLevel = input.level ?? "info";
  let title = input.title;
  let message = input.message;

  if (input.template !== undefined) {
    const tplRes = await getTemplateBySlug(env.DB, input.template);
    if (!tplRes.ok) {
      return tplRes;
    }
    const tpl = tplRes.value;
    if (tpl === null) {
      return { ok: false, error: "template_not_found", code: 404 };
    }

    const vars: Record<string, string | number | boolean> = {
      ...input.metadata,
      ...(input.vars ?? {}),
    };
    if (project && vars.project === undefined) {
      vars.project = project;
    }

    level = input.level ?? tpl.default_level;
    title = safeSliceCodeUnits(
      (input.title ?? renderTemplateString(tpl.title_template, vars)).trim(),
      100,
    );
    message = (input.message ?? renderTemplateString(tpl.message_template, vars)).trim();
  }

  if (!message || message.trim().length === 0) {
    return { ok: false, error: "invalid_message", code: 400 };
  }

  const finalTitle =
    title && title.length > 0 ? title : project ? `${project} 通知` : "NotifyHub 通知";

  return {
    ok: true,
    value: {
      project,
      level,
      title: finalTitle,
      message,
      tags: input.tags,
      metadata: input.metadata,
      link: input.link,
    },
  };
}

async function handleNotify(
  request: Request,
  env: AppEnv,
  ctx: ExecutionContext,
  requestId: string,
  url: URL,
  startedAt: number,
  urlKey?: string,
): Promise<Response> {
  const path = urlKey !== undefined ? "/v1/send/:key" : url.pathname;
  const isUrlPush = urlKey !== undefined;

  if (!isUrlPush && !isJsonContentType(request) && !isPlainTextContentType(request)) {
    return responseWithLog(
      requestId,
      env,
      path,
      400,
      startedAt,
      errorBody("invalid_content_type", 400),
    );
  }

  const bodyRes = await readBoundedBody(request);
  if (!bodyRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      bodyRes.code,
      startedAt,
      errorBody(bodyRes.error, bodyRes.code),
    );
  }
  const rawBody = bodyRes.value;

  const authRes = await authenticateNotifyRequest(request, env, rawBody, urlKey);
  if (!authRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      authRes.code,
      startedAt,
      errorBody(authRes.error, authRes.code),
      {
        authMethod: isUrlPush
          ? "url_key"
          : request.headers.has("Authorization")
            ? "bearer"
            : request.headers.has("X-Signature-256")
              ? "hmac"
              : undefined,
      },
    );
  }
  const auth = authRes.value;

  let inputRes: Result<NotifyInput>;
  if (isJsonContentType(request) && rawBody.trim().length > 0) {
    const parsed = parseJsonSafe(rawBody);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_json", 400),
        { authMethod: auth.method },
      );
    }
    inputRes = validateNotifyInput(parsed.value);
  } else if (isPlainTextContentType(request) || isUrlPush) {
    inputRes = validatePlainTextNotifyInput(rawBody, url);
  } else {
    return responseWithLog(
      requestId,
      env,
      path,
      400,
      startedAt,
      errorBody("invalid_json", 400),
      { authMethod: auth.method },
    );
  }

  if (!inputRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      inputRes.code,
      startedAt,
      errorBody(inputRes.error, inputRes.code),
      { authMethod: auth.method },
    );
  }
  const input = inputRes.value;

  const payloadRes = await resolveNormalizedPayload(env, input, auth.defaultProject);
  if (!payloadRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      payloadRes.code,
      startedAt,
      errorBody(payloadRes.error, payloadRes.code),
      { authMethod: auth.method },
    );
  }
  const payload = payloadRes.value;

  const settings = await getSystemSettings(env.DB);
  const routesRes = await resolveDeliveryRoutes(env.DB, payload, auth, {
    explicitTarget: input.target,
    explicitSilent: input.silent,
    quietHours: settings.quiet_hours,
  });

  if (!routesRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      routesRes.code,
      startedAt,
      errorBody(routesRes.error, routesRes.code),
      {
        target: input.target,
        project: payload.project,
        level: payload.level,
        authMethod: auth.method,
      },
    );
  }
  const routes = routesRes.value;

  if (payload.project) {
    ctx.waitUntil(
      recordDiscoveredProject(env.DB, payload.project, payload.level, routes[0]?.target.slug),
    );
  }

  const deliveries: DeliveryTargetOutcome[] = [];

  for (const route of routes) {
    const targetStarted = Date.now();
    const { target, filtered, silent } = route;

    if (filtered) {
      deliveries.push({
        target: target.slug,
        provider: target.provider,
        outcome: "filtered",
      });
      ctx.waitUntil(
        insertDelivery(env.DB, {
          request_id: requestId,
          project: payload.project,
          target_slug: target.slug,
          provider: target.provider,
          level: payload.level,
          auth_method: auth.method,
          key_id: auth.keyId,
          outcome: "filtered",
          status_code: 200,
          duration_ms: Date.now() - targetStarted,
        }),
      );
      continue;
    }

    const effectiveDedupTtl =
      input.dedupKey !== undefined
        ? (input.dedupTtl ?? (target.default_dedup_ttl > 0 ? target.default_dedup_ttl : 60))
        : 0;

    if (input.dedupKey !== undefined && effectiveDedupTtl > 0) {
      const dedupRes = await checkDedupWindow(env, {
        dedupId: `${target.slug}:${input.dedupKey}`,
        dedupKey: input.dedupKey,
        targetSlug: target.slug,
        provider: target.provider,
        targetConfig: target.config,
        project: payload.project,
        level: payload.level,
        windowSeconds: effectiveDedupTtl,
        emitSummary: settings.dedup_policy.emit_summary,
      });

      if (dedupRes.deduplicated) {
        deliveries.push({
          target: target.slug,
          provider: target.provider,
          outcome: "deduplicated",
        });
        ctx.waitUntil(
          insertDelivery(env.DB, {
            request_id: requestId,
            project: payload.project,
            target_slug: target.slug,
            provider: target.provider,
            level: payload.level,
            auth_method: auth.method,
            key_id: auth.keyId,
            outcome: "deduplicated",
            status_code: 200,
            duration_ms: Date.now() - targetStarted,
          }),
        );
        continue;
      }
    }

    const sendRes = await sendViaProvider({ target, payload, silent, env });
    const targetDuration = Date.now() - targetStarted;

    if (sendRes.ok) {
      deliveries.push({
        target: target.slug,
        provider: target.provider,
        outcome: "sent",
        message_id: parseMessageIdForResponse(sendRes.externalMessageId),
        fallback_plain: sendRes.fallbackPlain,
      });
      ctx.waitUntil(
        insertDelivery(env.DB, {
          request_id: requestId,
          project: payload.project,
          target_slug: target.slug,
          provider: target.provider,
          level: payload.level,
          auth_method: auth.method,
          key_id: auth.keyId,
          outcome: "sent",
          status_code: 200,
          external_message_id: sendRes.externalMessageId,
          fallback_plain: sendRes.fallbackPlain,
          duration_ms: targetDuration,
        }),
      );
      continue;
    }

    if (sendRes.retryable && settings.retry_policy.enabled && settings.retry_policy.delays_seconds.length > 0) {
      const queued = await enqueueRetryJob(env, {
        requestId,
        project: payload.project,
        targetSlug: target.slug,
        provider: target.provider,
        targetConfig: target.config,
        payload,
        silent,
        authMethod: auth.method,
        keyId: auth.keyId,
        delaysSeconds: settings.retry_policy.delays_seconds,
      });

      if (queued) {
        deliveries.push({
          target: target.slug,
          provider: target.provider,
          outcome: "retrying",
          error: sendRes.errorCode,
        });
        ctx.waitUntil(
          insertDelivery(env.DB, {
            request_id: requestId,
            project: payload.project,
            target_slug: target.slug,
            provider: target.provider,
            level: payload.level,
            auth_method: auth.method,
            key_id: auth.keyId,
            outcome: "retrying",
            status_code: 202,
            error_code: sendRes.errorCode,
            duration_ms: targetDuration,
          }),
        );
        continue;
      }
    }

    deliveries.push({
      target: target.slug,
      provider: target.provider,
      outcome: "failed",
      error: sendRes.errorCode ?? "delivery_failed",
    });
    ctx.waitUntil(
      insertDelivery(env.DB, {
        request_id: requestId,
        project: payload.project,
        target_slug: target.slug,
        provider: target.provider,
        level: payload.level,
        auth_method: auth.method,
        key_id: auth.keyId,
        outcome: "failed",
        status_code: sendRes.statusCode,
        error_code: sendRes.errorCode ?? "delivery_failed",
        duration_ms: targetDuration,
      }),
    );
  }

  const primaryTarget = deliveries[0]?.target;
  const logMeta = {
    target: primaryTarget,
    project: payload.project,
    level: payload.level,
    authMethod: auth.method,
  };

  if (deliveries.length === 1) {
    const single = deliveries[0];
    if (single.outcome === "sent") {
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        {
          ok: true,
          message_id: single.message_id,
          target: single.target,
          provider: single.provider,
          fallback_plain: single.fallback_plain ?? false,
          deliveries,
        },
        logMeta,
      );
    }
    if (single.outcome === "filtered") {
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, filtered: true, target: single.target, deliveries },
        logMeta,
      );
    }
    if (single.outcome === "deduplicated") {
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, deduplicated: true, target: single.target, deliveries },
        logMeta,
      );
    }
    if (single.outcome === "retrying") {
      return responseWithLog(
        requestId,
        env,
        path,
        202,
        startedAt,
        { ok: true, queued_for_retry: true, target: single.target, deliveries },
        logMeta,
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      502,
      startedAt,
      {
        ok: false,
        error: single.error ?? "delivery_failed",
        code: 502,
        deliveries,
      },
      logMeta,
    );
  }

  const allFailed = deliveries.every((d) => d.outcome === "failed");
  if (allFailed) {
    return responseWithLog(
      requestId,
      env,
      path,
      502,
      startedAt,
      {
        ok: false,
        error: deliveries[0]?.error ?? "delivery_failed",
        code: 502,
        deliveries,
      },
      logMeta,
    );
  }

  const anyRetryingOnly = deliveries.every(
    (d) => d.outcome === "retrying" || d.outcome === "failed",
  );
  const status = anyRetryingOnly ? 202 : 200;

  return responseWithLog(
    requestId,
    env,
    path,
    status,
    startedAt,
    {
      ok: true,
      queued_for_retry: anyRetryingOnly ? true : undefined,
      deliveries,
    },
    logMeta,
  );
}

async function handleLegacyChannels(
  request: Request,
  env: AppEnv,
  requestId: string,
  path: string,
  startedAt: number,
): Promise<Response> {
  const adminRes = await verifyAdminRequest(request, env);
  if (!adminRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      adminRes.code,
      startedAt,
      errorBody(adminRes.error, adminRes.code),
      { authMethod: "admin" },
    );
  }

  if (request.method === "GET") {
    const listRes = await listTargets(env.DB);
    if (!listRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        listRes.code,
        startedAt,
        errorBody(listRes.error, listRes.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, channels: listRes.value.map(sanitizeTargetForAdmin) },
      { authMethod: "admin" },
    );
  }

  const parsed = await readAndParseAdminJson(request);
  if (!parsed.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      parsed.code,
      startedAt,
      errorBody(parsed.error, parsed.code),
      { authMethod: "admin" },
    );
  }

  const cmdRes = validateLegacyChannelCommand(parsed.value);
  if (!cmdRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      cmdRes.code,
      startedAt,
      errorBody(cmdRes.error, cmdRes.code),
      { authMethod: "admin" },
    );
  }

  const cmd = cmdRes.value;
  if (cmd.action === "delete") {
    const delRes = await deleteTarget(env.DB, cmd.channel);
    if (!delRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        delRes.code,
        startedAt,
        errorBody(delRes.error, delRes.code),
        { target: cmd.channel, authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, action: "delete", channel: cmd.channel },
      { target: cmd.channel, authMethod: "admin" },
    );
  }

  const upsertRes = await upsertTarget(env.DB, {
    slug: cmd.channel,
    name: cmd.name,
    provider: "telegram",
    config: { chat_id: cmd.chat_id, thread_id: cmd.thread_id },
    allowed_levels: cmd.allowed_levels,
    silent_levels: cmd.silent_levels,
    default_dedup_ttl: cmd.default_dedup_ttl,
    is_default: cmd.is_default,
  });

  if (!upsertRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      upsertRes.code,
      startedAt,
      errorBody(upsertRes.error, upsertRes.code),
      { target: cmd.channel, authMethod: "admin" },
    );
  }

  return responseWithLog(
    requestId,
    env,
    path,
    200,
    startedAt,
    { ok: true, action: "upsert", channel: cmd.channel },
    { target: cmd.channel, authMethod: "admin" },
  );
}

async function handlePublicAdminAuth(
  request: Request,
  env: AppEnv,
  requestId: string,
  url: URL,
  subPath: string,
  startedAt: number,
): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  const isHttps = url.protocol === "https:";
  const ip = requestIp(request);

  // GET /v1/admin/auth/status
  if (subPath === "/auth/status" && method === "GET") {
    const userRes = await getAdminUser(env.DB);
    if (!userRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        userRes.code,
        startedAt,
        errorBody(userRes.error, userRes.code),
        { authMethod: "admin" },
      );
    }

    const initialized = userRes.value !== null;
    const sessionRes = await verifyAdminSessionCookie(request, env, false);
    if (sessionRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        {
          ok: true,
          initialized,
          authenticated: true,
          username: sessionRes.value.username,
          auth_type: "session",
        },
        { authMethod: "admin" },
      );
    }

    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      {
        ok: true,
        initialized,
        authenticated: false,
      },
      { authMethod: "admin" },
    );
  }

  // POST /v1/admin/auth/setup (first-run single-admin registration gated by MASTER_TOKEN)
  if (subPath === "/auth/setup" && method === "POST") {
    if (!env.MASTER_TOKEN || env.MASTER_TOKEN.length === 0) {
      return responseWithLog(
        requestId,
        env,
        path,
        500,
        startedAt,
        errorBody("admin_not_configured", 500),
        { authMethod: "admin" },
      );
    }

    const bf = await checkLoginBruteForce(env, ip);
    if (!bf.allowed) {
      return responseWithLog(
        requestId,
        env,
        path,
        429,
        startedAt,
        {
          ok: false,
          error: "too_many_login_attempts",
          code: 429,
          retry_after_seconds: bf.retryAfterSeconds,
        },
        {
          authMethod: "admin",
          extraHeaders: { "retry-after": String(bf.retryAfterSeconds) },
        },
      );
    }

    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }

    const valid = validateAdminSetupInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }

    if (!timingSafeEqual(valid.value.setupToken, env.MASTER_TOKEN)) {
      const failStatus = await recordLoginFailure(env, ip);
      if (failStatus.remainingAttempts <= 0) {
        return responseWithLog(
          requestId,
          env,
          path,
          429,
          startedAt,
          {
            ok: false,
            error: "too_many_login_attempts",
            code: 429,
            retry_after_seconds: failStatus.retryAfterSeconds,
          },
          {
            authMethod: "admin",
            extraHeaders: { "retry-after": String(failStatus.retryAfterSeconds) },
          },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        401,
        startedAt,
        {
          ok: false,
          error: "invalid_setup_token",
          code: 401,
          remaining_attempts: failStatus.remainingAttempts,
        },
        { authMethod: "admin" },
      );
    }

    const passwordHash = await hashPassword(valid.value.password);
    const created = await createSingleAdminUser(env.DB, valid.value.username, passwordHash);
    if (!created.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        created.code,
        startedAt,
        errorBody(created.error, created.code),
        { authMethod: "admin" },
      );
    }

    await clearLoginFailures(env, ip);
    const sessionMat = await generateSessionMaterial();
    const sessionRes = await createAdminSession(env.DB, {
      tokenHash: sessionMat.hash,
      username: created.value.username,
      ipAddress: ip,
      userAgent: request.headers.get("User-Agent") ?? undefined,
      ttlSeconds: SESSION_TTL_REMEMBER_SECONDS,
    });
    if (!sessionRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        sessionRes.code,
        startedAt,
        errorBody(sessionRes.error, sessionRes.code),
        { authMethod: "admin" },
      );
    }

    return responseWithLog(
      requestId,
      env,
      path,
      201,
      startedAt,
      { ok: true, username: created.value.username },
      {
        authMethod: "admin",
        extraHeaders: {
          "set-cookie": buildSessionCookie(
            sessionMat.token,
            SESSION_TTL_REMEMBER_SECONDS,
            isHttps,
          ),
        },
      },
    );
  }

  // POST /v1/admin/auth/login (username + password + dual-layer DO anti-brute-force)
  if (subPath === "/auth/login" && method === "POST") {
    const bf = await checkLoginBruteForce(env, ip);
    if (!bf.allowed) {
      return responseWithLog(
        requestId,
        env,
        path,
        429,
        startedAt,
        {
          ok: false,
          error: "too_many_login_attempts",
          code: 429,
          retry_after_seconds: bf.retryAfterSeconds,
        },
        {
          authMethod: "admin",
          extraHeaders: { "retry-after": String(bf.retryAfterSeconds) },
        },
      );
    }

    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }

    const valid = validateAdminLoginInput(parsed.value);
    if (!valid.ok) {
      const failStatus = await recordLoginFailure(env, ip);
      return responseWithLog(
        requestId,
        env,
        path,
        failStatus.remainingAttempts <= 0 ? 429 : 401,
        startedAt,
        failStatus.remainingAttempts <= 0
          ? {
              ok: false,
              error: "too_many_login_attempts",
              code: 429,
              retry_after_seconds: failStatus.retryAfterSeconds,
            }
          : {
              ok: false,
              error: "invalid_credentials",
              code: 401,
              remaining_attempts: failStatus.remainingAttempts,
            },
        {
          authMethod: "admin",
          extraHeaders:
            failStatus.remainingAttempts <= 0
              ? { "retry-after": String(failStatus.retryAfterSeconds) }
              : undefined,
        },
      );
    }

    const userRes = await getAdminUser(env.DB);
    if (!userRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        userRes.code,
        startedAt,
        errorBody(userRes.error, userRes.code),
        { authMethod: "admin" },
      );
    }
    const user = userRes.value;
    if (user === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        403,
        startedAt,
        errorBody("admin_not_initialized", 403),
        { authMethod: "admin" },
      );
    }

    const usernameMatch = timingSafeEqual(valid.value.username, user.username);
    let passwordMatch = false;
    if (usernameMatch) {
      passwordMatch = await verifyPassword(valid.value.password, user.password_hash);
    } else {
      await runDummyPasswordCheck(valid.value.password);
    }

    if (!usernameMatch || !passwordMatch) {
      const failStatus = await recordLoginFailure(env, ip);
      if (failStatus.remainingAttempts <= 0) {
        return responseWithLog(
          requestId,
          env,
          path,
          429,
          startedAt,
          {
            ok: false,
            error: "too_many_login_attempts",
            code: 429,
            retry_after_seconds: failStatus.retryAfterSeconds,
          },
          {
            authMethod: "admin",
            extraHeaders: { "retry-after": String(failStatus.retryAfterSeconds) },
          },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        401,
        startedAt,
        {
          ok: false,
          error: "invalid_credentials",
          code: 401,
          remaining_attempts: failStatus.remainingAttempts,
        },
        { authMethod: "admin" },
      );
    }

    await clearLoginFailures(env, ip);
    const ttlSeconds = valid.value.remember
      ? SESSION_TTL_REMEMBER_SECONDS
      : SESSION_TTL_SHORT_SECONDS;
    const sessionMat = await generateSessionMaterial();
    const sessionRes = await createAdminSession(env.DB, {
      tokenHash: sessionMat.hash,
      username: user.username,
      ipAddress: ip,
      userAgent: request.headers.get("User-Agent") ?? undefined,
      ttlSeconds,
    });
    if (!sessionRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        sessionRes.code,
        startedAt,
        errorBody(sessionRes.error, sessionRes.code),
        { authMethod: "admin" },
      );
    }

    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, username: user.username },
      {
        authMethod: "admin",
        extraHeaders: {
          "set-cookie": buildSessionCookie(sessionMat.token, ttlSeconds, isHttps),
        },
      },
    );
  }

  // POST /v1/admin/auth/logout
  if (subPath === "/auth/logout" && method === "POST") {
    const token = parseCookieValue(request.headers.get("Cookie"), ADMIN_SESSION_COOKIE);
    if (token !== null) {
      if (request.headers.get(ADMIN_CSRF_HEADER) !== "1") {
        return responseWithLog(
          requestId,
          env,
          path,
          403,
          startedAt,
          errorBody("csrf_header_required", 403),
          { authMethod: "admin" },
        );
      }
      await deleteAdminSessionByHash(env.DB, await hashSha256Hex(token));
    }

    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true },
      {
        authMethod: "admin",
        extraHeaders: { "set-cookie": buildClearSessionCookie(isHttps) },
      },
    );
  }

  // POST /v1/admin/auth/reset-password (recovery using MASTER_TOKEN)
  if (subPath === "/auth/reset-password" && method === "POST") {
    if (!env.MASTER_TOKEN || env.MASTER_TOKEN.length === 0) {
      return responseWithLog(
        requestId,
        env,
        path,
        500,
        startedAt,
        errorBody("admin_not_configured", 500),
        { authMethod: "admin" },
      );
    }

    const bf = await checkLoginBruteForce(env, ip);
    if (!bf.allowed) {
      return responseWithLog(
        requestId,
        env,
        path,
        429,
        startedAt,
        {
          ok: false,
          error: "too_many_login_attempts",
          code: 429,
          retry_after_seconds: bf.retryAfterSeconds,
        },
        {
          authMethod: "admin",
          extraHeaders: { "retry-after": String(bf.retryAfterSeconds) },
        },
      );
    }

    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }

    const valid = validateAdminResetPasswordInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }

    if (!timingSafeEqual(valid.value.masterToken, env.MASTER_TOKEN)) {
      const failStatus = await recordLoginFailure(env, ip);
      if (failStatus.remainingAttempts <= 0) {
        return responseWithLog(
          requestId,
          env,
          path,
          429,
          startedAt,
          {
            ok: false,
            error: "too_many_login_attempts",
            code: 429,
            retry_after_seconds: failStatus.retryAfterSeconds,
          },
          {
            authMethod: "admin",
            extraHeaders: { "retry-after": String(failStatus.retryAfterSeconds) },
          },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        401,
        startedAt,
        {
          ok: false,
          error: "invalid_master_token",
          code: 401,
          remaining_attempts: failStatus.remainingAttempts,
        },
        { authMethod: "admin" },
      );
    }

    const userRes = await getAdminUser(env.DB);
    if (!userRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        userRes.code,
        startedAt,
        errorBody(userRes.error, userRes.code),
        { authMethod: "admin" },
      );
    }
    if (userRes.value === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        404,
        startedAt,
        errorBody("admin_not_initialized", 404),
        { authMethod: "admin" },
      );
    }

    const nextUsername = valid.value.newUsername ?? userRes.value.username;
    const nextHash = await hashPassword(valid.value.newPassword);
    const updated = await updateSingleAdminCredentials(env.DB, nextUsername, nextHash);
    if (!updated.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        updated.code,
        startedAt,
        errorBody(updated.error, updated.code),
        { authMethod: "admin" },
      );
    }

    await deleteAllAdminSessions(env.DB);
    await clearLoginFailures(env, ip);

    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, username: nextUsername },
      {
        authMethod: "admin",
        extraHeaders: { "set-cookie": buildClearSessionCookie(isHttps) },
      },
    );
  }

  return null;
}

async function handleAdminApi(
  request: Request,
  env: AppEnv,
  ctx: ExecutionContext,
  requestId: string,
  url: URL,
  startedAt: number,
): Promise<Response> {
  const path = url.pathname;
  const subPath = path.slice("/v1/admin".length);

  // Public auth endpoints (status / setup / login / logout / reset-password)
  const publicAuthResponse = await handlePublicAdminAuth(
    request,
    env,
    requestId,
    url,
    subPath,
    startedAt,
  );
  if (publicAuthResponse !== null) {
    return publicAuthResponse;
  }

  const adminRes = await verifyAdminRequest(request, env);
  if (!adminRes.ok) {
    return responseWithLog(
      requestId,
      env,
      path,
      adminRes.code,
      startedAt,
      errorBody(adminRes.error, adminRes.code),
      { authMethod: "admin" },
    );
  }

  const method = request.method;
  const adminAuth = adminRes.value;

  // 1. Overview
  if (method === "GET" && subPath === "/overview") {
    const statsRes = await getOverviewStats(env, currentVersion(env));
    if (!statsRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        statsRes.code,
        startedAt,
        errorBody(statsRes.error, statsRes.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, ...statsRes.value },
      { authMethod: "admin" },
    );
  }

  // 2. Targets CRUD + Test
  if (subPath === "/targets" && method === "GET") {
    const listRes = await listTargets(env.DB);
    if (!listRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        listRes.code,
        startedAt,
        errorBody(listRes.error, listRes.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, items: listRes.value.map(sanitizeTargetForAdmin) },
      { authMethod: "admin" },
    );
  }

  if (subPath === "/targets" && method === "POST") {
    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }
    const valid = validateTargetInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }
    const saved = await upsertTarget(env.DB, valid.value);
    if (!saved.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        saved.code,
        startedAt,
        errorBody(saved.error, saved.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, target: sanitizeTargetForAdmin(saved.value) },
      { target: saved.value.slug, authMethod: "admin" },
    );
  }

  const targetTestMatch = /^\/targets\/([^/]+)\/test$/.exec(subPath);
  if (targetTestMatch && method === "POST") {
    const slug = safeDecodeURIComponent(targetTestMatch[1]);
    if (slug === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_path_param", 400),
        { authMethod: "admin" },
      );
    }
    const targetRes = await getTargetBySlug(env.DB, slug);
    if (!targetRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        targetRes.code,
        startedAt,
        errorBody(targetRes.error, targetRes.code),
        { authMethod: "admin" },
      );
    }
    if (targetRes.value === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        404,
        startedAt,
        errorBody("target_not_found", 404),
        { target: slug, authMethod: "admin" },
      );
    }

    const target = targetRes.value;
    const testPayload: NormalizedNotifyPayload = {
      project: "notifyhub-console",
      level: "success",
      title: "NotifyHub 连通性测试",
      message: `目标「${target.name}」(${target.slug}) 配置正常，已成功连通！`,
      tags: ["test"],
      metadata: {
        target: target.slug,
        provider: target.provider,
        version: currentVersion(env),
      },
    };

    const sendStarted = Date.now();
    const sendRes = await sendViaProvider({ target, payload: testPayload, silent: false, env });
    ctx.waitUntil(
      insertDelivery(env.DB, {
        request_id: requestId,
        project: testPayload.project,
        target_slug: target.slug,
        provider: target.provider,
        level: testPayload.level,
        auth_method: "admin_test",
        outcome: sendRes.ok ? "sent" : "failed",
        status_code: sendRes.statusCode,
        external_message_id: sendRes.externalMessageId,
        fallback_plain: sendRes.fallbackPlain,
        error_code: sendRes.errorCode,
        duration_ms: Date.now() - sendStarted,
      }),
    );

    if (!sendRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        502,
        startedAt,
        errorBody(sendRes.errorCode ?? "test_send_failed", 502),
        { target: slug, authMethod: "admin" },
      );
    }

    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      {
        ok: true,
        target: target.slug,
        message_id: parseMessageIdForResponse(sendRes.externalMessageId),
        fallback_plain: sendRes.fallbackPlain ?? false,
      },
      { target: slug, authMethod: "admin" },
    );
  }

  const targetItemMatch = /^\/targets\/([^/]+)$/.exec(subPath);
  if (targetItemMatch) {
    const slug = safeDecodeURIComponent(targetItemMatch[1]);
    if (slug === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_path_param", 400),
        { authMethod: "admin" },
      );
    }
    if (method === "PUT") {
      const parsed = await readAndParseAdminJson(request);
      if (!parsed.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          parsed.code,
          startedAt,
          errorBody(parsed.error, parsed.code),
          { authMethod: "admin" },
        );
      }
      const valid = validateTargetInput(parsed.value, slug);
      if (!valid.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          valid.code,
          startedAt,
          errorBody(valid.error, valid.code),
          { authMethod: "admin" },
        );
      }
      const saved = await upsertTarget(env.DB, valid.value);
      if (!saved.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          saved.code,
          startedAt,
          errorBody(saved.error, saved.code),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, target: sanitizeTargetForAdmin(saved.value) },
        { target: slug, authMethod: "admin" },
      );
    }

    if (method === "DELETE") {
      const delRes = await deleteTarget(env.DB, slug);
      if (!delRes.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          delRes.code,
          startedAt,
          errorBody(delRes.error, delRes.code),
          { authMethod: "admin" },
        );
      }
      if (!delRes.value) {
        return responseWithLog(
          requestId,
          env,
          path,
          404,
          startedAt,
          errorBody("target_not_found", 404),
          { target: slug, authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, deleted: slug },
        { target: slug, authMethod: "admin" },
      );
    }
  }

  // 3. API Keys CRUD
  if (subPath === "/keys" && method === "GET") {
    const listRes = await listApiKeys(env.DB);
    if (!listRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        listRes.code,
        startedAt,
        errorBody(listRes.error, listRes.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, items: listRes.value },
      { authMethod: "admin" },
    );
  }

  if (subPath === "/keys" && method === "POST") {
    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }
    const valid = validateApiKeyCreateInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }
    const material = await generateApiKeyMaterial();
    const created = await createApiKey(env.DB, valid.value, material.prefix, material.hash);
    if (!created.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        created.code,
        startedAt,
        errorBody(created.error, created.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      201,
      startedAt,
      {
        ok: true,
        key: created.value,
        plaintext_key: material.plaintext,
      },
      { authMethod: "admin" },
    );
  }

  const keyItemMatch = /^\/keys\/([^/]+)$/.exec(subPath);
  if (keyItemMatch) {
    const id = safeDecodeURIComponent(keyItemMatch[1]);
    if (id === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_path_param", 400),
        { authMethod: "admin" },
      );
    }
    if (method === "PATCH") {
      const parsed = await readAndParseAdminJson(request);
      if (!parsed.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          parsed.code,
          startedAt,
          errorBody(parsed.error, parsed.code),
          { authMethod: "admin" },
        );
      }
      const valid = validateApiKeyUpdateInput(parsed.value);
      if (!valid.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          valid.code,
          startedAt,
          errorBody(valid.error, valid.code),
          { authMethod: "admin" },
        );
      }
      const updated = await updateApiKey(env.DB, id, valid.value);
      if (!updated.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          updated.code,
          startedAt,
          errorBody(updated.error, updated.code),
          { authMethod: "admin" },
        );
      }
      if (updated.value === null) {
        return responseWithLog(
          requestId,
          env,
          path,
          404,
          startedAt,
          errorBody("key_not_found", 404),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, key: updated.value },
        { authMethod: "admin" },
      );
    }

    if (method === "DELETE") {
      const delRes = await deleteApiKey(env.DB, id);
      if (!delRes.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          delRes.code,
          startedAt,
          errorBody(delRes.error, delRes.code),
          { authMethod: "admin" },
        );
      }
      if (!delRes.value) {
        return responseWithLog(
          requestId,
          env,
          path,
          404,
          startedAt,
          errorBody("key_not_found", 404),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, deleted: id },
        { authMethod: "admin" },
      );
    }
  }

  // 4. Routing Rules CRUD
  if (subPath === "/rules" && method === "GET") {
    const res = await listRoutingRules(env.DB);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, items: res.value },
      { authMethod: "admin" },
    );
  }

  if (subPath === "/rules" && method === "POST") {
    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }
    const valid = validateRoutingRuleInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }
    const created = await createRoutingRule(env.DB, valid.value);
    if (!created.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        created.code,
        startedAt,
        errorBody(created.error, created.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      201,
      startedAt,
      { ok: true, rule: created.value },
      { authMethod: "admin" },
    );
  }

  const ruleItemMatch = /^\/rules\/([^/]+)$/.exec(subPath);
  if (ruleItemMatch) {
    const id = safeDecodeURIComponent(ruleItemMatch[1]);
    if (id === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_path_param", 400),
        { authMethod: "admin" },
      );
    }
    if (method === "PUT") {
      const parsed = await readAndParseAdminJson(request);
      if (!parsed.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          parsed.code,
          startedAt,
          errorBody(parsed.error, parsed.code),
          { authMethod: "admin" },
        );
      }
      const valid = validateRoutingRuleInput(parsed.value);
      if (!valid.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          valid.code,
          startedAt,
          errorBody(valid.error, valid.code),
          { authMethod: "admin" },
        );
      }
      const updated = await updateRoutingRule(env.DB, id, valid.value);
      if (!updated.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          updated.code,
          startedAt,
          errorBody(updated.error, updated.code),
          { authMethod: "admin" },
        );
      }
      if (updated.value === null) {
        return responseWithLog(
          requestId,
          env,
          path,
          404,
          startedAt,
          errorBody("rule_not_found", 404),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, rule: updated.value },
        { authMethod: "admin" },
      );
    }

    if (method === "DELETE") {
      const delRes = await deleteRoutingRule(env.DB, id);
      if (!delRes.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          delRes.code,
          startedAt,
          errorBody(delRes.error, delRes.code),
          { authMethod: "admin" },
        );
      }
      if (!delRes.value) {
        return responseWithLog(
          requestId,
          env,
          path,
          404,
          startedAt,
          errorBody("rule_not_found", 404),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, deleted: id },
        { authMethod: "admin" },
      );
    }
  }

  // 5. Templates CRUD
  if (subPath === "/templates" && method === "GET") {
    const res = await listTemplates(env.DB);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, items: res.value },
      { authMethod: "admin" },
    );
  }

  if (subPath === "/templates" && method === "POST") {
    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }
    const valid = validateTemplateInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }
    const saved = await upsertTemplate(env.DB, valid.value);
    if (!saved.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        saved.code,
        startedAt,
        errorBody(saved.error, saved.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, template: saved.value },
      { authMethod: "admin" },
    );
  }

  const tplItemMatch = /^\/templates\/([^/]+)$/.exec(subPath);
  if (tplItemMatch) {
    const slug = safeDecodeURIComponent(tplItemMatch[1]);
    if (slug === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_path_param", 400),
        { authMethod: "admin" },
      );
    }
    if (method === "PUT") {
      const parsed = await readAndParseAdminJson(request);
      if (!parsed.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          parsed.code,
          startedAt,
          errorBody(parsed.error, parsed.code),
          { authMethod: "admin" },
        );
      }
      const valid = validateTemplateInput(parsed.value, slug);
      if (!valid.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          valid.code,
          startedAt,
          errorBody(valid.error, valid.code),
          { authMethod: "admin" },
        );
      }
      const saved = await upsertTemplate(env.DB, valid.value);
      if (!saved.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          saved.code,
          startedAt,
          errorBody(saved.error, saved.code),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, template: saved.value },
        { authMethod: "admin" },
      );
    }

    if (method === "DELETE") {
      const delRes = await deleteTemplate(env.DB, slug);
      if (!delRes.ok) {
        return responseWithLog(
          requestId,
          env,
          path,
          delRes.code,
          startedAt,
          errorBody(delRes.error, delRes.code),
          { authMethod: "admin" },
        );
      }
      if (!delRes.value) {
        return responseWithLog(
          requestId,
          env,
          path,
          404,
          startedAt,
          errorBody("template_not_found", 404),
          { authMethod: "admin" },
        );
      }
      return responseWithLog(
        requestId,
        env,
        path,
        200,
        startedAt,
        { ok: true, deleted: slug },
        { authMethod: "admin" },
      );
    }
  }

  // 6. Auto-discovered projects
  if (subPath === "/projects" && method === "GET") {
    const res = await listDiscoveredProjects(env.DB);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, items: res.value },
      { authMethod: "admin" },
    );
  }

  // 7. Deliveries audit log
  if (subPath === "/deliveries" && method === "GET") {
    const queryRes = parseDeliveryQuery(url);
    if (!queryRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        queryRes.code,
        startedAt,
        errorBody(queryRes.error, queryRes.code),
        { authMethod: "admin" },
      );
    }
    const res = await queryDeliveries(env.DB, queryRes.value);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, ...res.value },
      { authMethod: "admin" },
    );
  }

  // 8. System Settings
  if (subPath === "/settings" && method === "GET") {
    const settings = await getSystemSettings(env.DB);
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, settings },
      { authMethod: "admin" },
    );
  }

  if (subPath === "/settings" && method === "PUT") {
    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }
    const valid = validateSettingsPatch(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }
    const saved = await updateSystemSettings(env.DB, valid.value);
    if (!saved.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        saved.code,
        startedAt,
        errorBody(saved.error, saved.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, settings: saved.value },
      { authMethod: "admin" },
    );
  }

  // 9. Admin Account Security & Active Sessions
  if (subPath === "/auth/password" && method === "POST") {
    const parsed = await readAndParseAdminJson(request);
    if (!parsed.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        parsed.code,
        startedAt,
        errorBody(parsed.error, parsed.code),
        { authMethod: "admin" },
      );
    }
    const valid = validateAdminPasswordChangeInput(parsed.value);
    if (!valid.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        valid.code,
        startedAt,
        errorBody(valid.error, valid.code),
        { authMethod: "admin" },
      );
    }

    const userRes = await getAdminUser(env.DB);
    if (!userRes.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        userRes.code,
        startedAt,
        errorBody(userRes.error, userRes.code),
        { authMethod: "admin" },
      );
    }
    if (userRes.value === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        404,
        startedAt,
        errorBody("admin_not_initialized", 404),
        { authMethod: "admin" },
      );
    }

    if (adminAuth.authType === "session") {
      if (!valid.value.currentPassword) {
        return responseWithLog(
          requestId,
          env,
          path,
          400,
          startedAt,
          errorBody("current_password_required", 400),
          { authMethod: "admin" },
        );
      }
      const okPwd = await verifyPassword(valid.value.currentPassword, userRes.value.password_hash);
      if (!okPwd) {
        return responseWithLog(
          requestId,
          env,
          path,
          401,
          startedAt,
          errorBody("invalid_current_password", 401),
          { authMethod: "admin" },
        );
      }
    }

    const nextUsername = valid.value.newUsername ?? userRes.value.username;
    const nextHash = await hashPassword(valid.value.newPassword);
    const updated = await updateSingleAdminCredentials(env.DB, nextUsername, nextHash);
    if (!updated.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        updated.code,
        startedAt,
        errorBody(updated.error, updated.code),
        { authMethod: "admin" },
      );
    }

    // Revoke all old sessions and issue a fresh session cookie if currently on session auth
    await deleteAllAdminSessions(env.DB);
    let extraHeaders: Record<string, string> | undefined;
    if (adminAuth.authType === "session") {
      const mat = await generateSessionMaterial();
      const sesRes = await createAdminSession(env.DB, {
        tokenHash: mat.hash,
        username: nextUsername,
        ipAddress: adminAuth.ipAddress,
        userAgent: request.headers.get("User-Agent") ?? undefined,
        ttlSeconds: SESSION_TTL_REMEMBER_SECONDS,
      });
      if (sesRes.ok) {
        extraHeaders = {
          "set-cookie": buildSessionCookie(
            mat.token,
            SESSION_TTL_REMEMBER_SECONDS,
            url.protocol === "https:",
          ),
        };
      }
    }

    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, username: nextUsername },
      { authMethod: "admin", extraHeaders },
    );
  }

  if (subPath === "/sessions" && method === "GET") {
    const res = await listAdminSessions(env.DB, adminAuth.sessionId);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, items: res.value },
      { authMethod: "admin" },
    );
  }

  if (subPath === "/sessions" && method === "DELETE") {
    const res = await deleteAllAdminSessions(env.DB, adminAuth.sessionId);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, revoked: res.value },
      { authMethod: "admin" },
    );
  }

  const sessionItemMatch = /^\/sessions\/([^/]+)$/.exec(subPath);
  if (sessionItemMatch && method === "DELETE") {
    const id = safeDecodeURIComponent(sessionItemMatch[1]);
    if (id === null) {
      return responseWithLog(
        requestId,
        env,
        path,
        400,
        startedAt,
        errorBody("invalid_path_param", 400),
        { authMethod: "admin" },
      );
    }
    const res = await deleteAdminSessionById(env.DB, id);
    if (!res.ok) {
      return responseWithLog(
        requestId,
        env,
        path,
        res.code,
        startedAt,
        errorBody(res.error, res.code),
        { authMethod: "admin" },
      );
    }
    if (!res.value) {
      return responseWithLog(
        requestId,
        env,
        path,
        404,
        startedAt,
        errorBody("session_not_found", 404),
        { authMethod: "admin" },
      );
    }
    return responseWithLog(
      requestId,
      env,
      path,
      200,
      startedAt,
      { ok: true, deleted: id },
      { authMethod: "admin" },
    );
  }

  return responseWithLog(
    requestId,
    env,
    path,
    404,
    startedAt,
    errorBody("not_found", 404),
    { authMethod: "admin" },
  );
}

function healthResponse(env: AppEnv): HealthResponse {
  return {
    status: "ok",
    version: currentVersion(env),
    api_version: API_VERSION,
    schema_version: SCHEMA_VERSION,
  };
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> {
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();
    const url = new URL(request.url);

    try {
      // Health check
      if (request.method === "GET" && (url.pathname === "/health" || url.pathname === "/v1/health")) {
        return responseWithLog(requestId, env, url.pathname, 200, startedAt, healthResponse(env));
      }

      // Built-in Web Console
      if (request.method === "GET" && (url.pathname === "/admin" || url.pathname === "/admin/")) {
        logRequest({
          requestId,
          path: url.pathname,
          status: 200,
          durationMs: Date.now() - startedAt,
        });
        return htmlResponse(renderAdminUiHtml(currentVersion(env)), requestId, env);
      }

      // Primary Notification Endpoints (v1 + legacy alias)
      if (url.pathname === "/v1/notify" || url.pathname === "/notify") {
        if (request.method !== "POST") {
          return responseWithLog(
            requestId,
            env,
            url.pathname,
            405,
            startedAt,
            errorBody("method_not_allowed", 405),
          );
        }
        await ensureDatabaseSchema(env.DB);
        return handleNotify(request, env, ctx, requestId, url, startedAt);
      }

      // Opt-in URL Quick Push (/v1/send/:key)
      const urlPushMatch = /^\/v1\/send\/([^/]+)$/.exec(url.pathname);
      if (urlPushMatch) {
        if (request.method !== "GET" && request.method !== "POST") {
          return responseWithLog(
            requestId,
            env,
            "/v1/send/:key",
            405,
            startedAt,
            errorBody("method_not_allowed", 405),
          );
        }
        const rawKey = safeDecodeURIComponent(urlPushMatch[1]);
        if (rawKey === null) {
          return responseWithLog(
            requestId,
            env,
            "/v1/send/:key",
            401,
            startedAt,
            errorBody("invalid_token", 401),
            { authMethod: "url_key" },
          );
        }
        await ensureDatabaseSchema(env.DB);
        return handleNotify(request, env, ctx, requestId, url, startedAt, rawKey);
      }

      // Legacy /channels Admin Compatibility Endpoint
      if (url.pathname === "/channels") {
        if (request.method !== "GET" && request.method !== "POST") {
          return responseWithLog(
            requestId,
            env,
            url.pathname,
            405,
            startedAt,
            errorBody("method_not_allowed", 405),
          );
        }
        await ensureDatabaseSchema(env.DB);
        return handleLegacyChannels(request, env, requestId, url.pathname, startedAt);
      }

      // v1 Admin API
      if (url.pathname.startsWith("/v1/admin/")) {
        await ensureDatabaseSchema(env.DB);
        return handleAdminApi(request, env, ctx, requestId, url, startedAt);
      }

      return responseWithLog(
        requestId,
        env,
        url.pathname,
        404,
        startedAt,
        errorBody("not_found", 404),
      );
    } catch (error) {
      logUnhandledError(requestId, url.pathname, Date.now() - startedAt, error);
      return jsonResponse(errorBody("internal_error", 500), 500, requestId, env);
    }
  },
} satisfies ExportedHandler<AppEnv>;
