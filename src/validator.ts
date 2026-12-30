import { isSupportedProvider, validateProviderConfig } from "./providers/registry";
import { ALL_NOTIFY_LEVELS } from "./store";
import type {
  ApiKeyCreateInput,
  ApiKeyUpdateInput,
  DeliveryOutcome,
  DeliveryQuery,
  LegacyChannelCommand,
  MetadataValue,
  NotifyInput,
  NotifyLevel,
  NotifyLink,
  Result,
  RoutingRuleInput,
  SystemSettingsPatch,
  TargetInput,
  TemplateInput,
} from "./types";

const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const PROJECT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$/;
const RULE_PROJECT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_./-]{0,62}\*?$|^\*$/;
const TAG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$/;
const TIME_HHMM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const VALID_OUTCOMES: readonly DeliveryOutcome[] = [
  "sent",
  "filtered",
  "deduplicated",
  "retrying",
  "failed",
];

function fail<T>(error: string, code = 400): Result<T> {
  return { ok: false, error, code };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNotifyLevel(value: unknown): value is NotifyLevel {
  return typeof value === "string" && (ALL_NOTIFY_LEVELS as readonly string[]).includes(value);
}

export function notifyLevels(): NotifyLevel[] {
  return [...ALL_NOTIFY_LEVELS];
}

function isValidSlug(value: unknown): value is string {
  return typeof value === "string" && SLUG_PATTERN.test(value);
}

export function isValidProject(value: unknown): value is string {
  return typeof value === "string" && PROJECT_PATTERN.test(value);
}

function isMetadataValue(value: unknown): value is MetadataValue {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function validateMetadataRecord(
  value: unknown,
  errorCode: string,
): Result<Record<string, MetadataValue>> {
  if (value === undefined) {
    return { ok: true, value: {} };
  }
  if (!isRecord(value)) {
    return fail(errorCode);
  }
  const entries = Object.entries(value);
  if (entries.length > 32) {
    return fail(errorCode);
  }
  const normalized: Record<string, MetadataValue> = {};
  for (const [key, val] of entries) {
    if (key.length === 0 || key.length > 64 || !isMetadataValue(val)) {
      return fail(errorCode);
    }
    if (typeof val === "string" && val.length > 512) {
      return fail(errorCode);
    }
    normalized[key] = val;
  }
  return { ok: true, value: normalized };
}

function validateLink(value: unknown): Result<NotifyLink | undefined> {
  if (value === undefined) {
    return { ok: true, value: undefined };
  }
  if (!isRecord(value)) {
    return fail("invalid_link");
  }
  const { text, url } = value;
  if (typeof text !== "string" || text.trim().length === 0 || text.length > 80) {
    return fail("invalid_link");
  }
  if (typeof url !== "string" || url.length === 0 || url.length > 2048) {
    return fail("invalid_link");
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return fail("invalid_link");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return fail("invalid_link");
  }
  return { ok: true, value: { text: text.trim(), url: parsed.toString() } };
}

function validateTags(value: unknown): Result<string[]> {
  if (value === undefined) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(value) || value.length > 16) {
    return fail("invalid_tags");
  }
  const tags: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !TAG_PATTERN.test(entry)) {
      return fail("invalid_tags");
    }
    tags.push(entry);
  }
  return { ok: true, value: [...new Set(tags)] };
}

function validateLevelList(value: unknown, errorCode: string): Result<NotifyLevel[]> {
  if (!Array.isArray(value) || !value.every((entry) => isNotifyLevel(entry))) {
    return fail(errorCode);
  }
  return { ok: true, value: [...new Set(value)] };
}

export function validateNotifyInput(input: unknown): Result<NotifyInput> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  const rawTarget = input.target ?? input.channel;
  if (rawTarget !== undefined && !isValidSlug(rawTarget)) {
    return fail("invalid_target");
  }

  const rawProject = input.project;
  if (rawProject !== undefined && !isValidProject(rawProject)) {
    return fail("invalid_project");
  }

  const rawLevel = input.level;
  if (rawLevel !== undefined && !isNotifyLevel(rawLevel)) {
    return fail("invalid_level");
  }

  const rawTemplate = input.template;
  if (rawTemplate !== undefined && !isValidSlug(rawTemplate)) {
    return fail("invalid_template");
  }

  const rawTitle = input.title;
  if (
    rawTitle !== undefined &&
    (typeof rawTitle !== "string" || rawTitle.trim().length === 0 || rawTitle.length > 100)
  ) {
    return fail("invalid_title");
  }

  const rawMessage = input.message ?? input.text ?? input.content;
  if (rawTemplate === undefined) {
    if (
      typeof rawMessage !== "string" ||
      rawMessage.trim().length === 0 ||
      rawMessage.length > 8000
    ) {
      return fail("invalid_message");
    }
  } else if (
    rawMessage !== undefined &&
    (typeof rawMessage !== "string" || rawMessage.length > 8000)
  ) {
    return fail("invalid_message");
  }

  const tagsResult = validateTags(input.tags);
  if (!tagsResult.ok) {
    return tagsResult;
  }

  const metadataResult = validateMetadataRecord(input.metadata, "invalid_metadata");
  if (!metadataResult.ok) {
    return metadataResult;
  }

  const varsResult = validateMetadataRecord(input.vars, "invalid_vars");
  if (!varsResult.ok) {
    return varsResult;
  }

  const linkResult = validateLink(input.link);
  if (!linkResult.ok) {
    return linkResult;
  }

  if (input.silent !== undefined && typeof input.silent !== "boolean") {
    return fail("invalid_silent");
  }

  const rawDedupKey = input.dedup_key;
  if (
    rawDedupKey !== undefined &&
    (typeof rawDedupKey !== "string" ||
      rawDedupKey.trim().length === 0 ||
      rawDedupKey.length > 128)
  ) {
    return fail("invalid_dedup_key");
  }

  const rawDedupTtl = input.dedup_ttl;
  if (
    rawDedupTtl !== undefined &&
    (typeof rawDedupTtl !== "number" ||
      !Number.isInteger(rawDedupTtl) ||
      rawDedupTtl < 10 ||
      rawDedupTtl > 86_400)
  ) {
    return fail("invalid_dedup_ttl");
  }

  return {
    ok: true,
    value: {
      target: rawTarget,
      project: rawProject,
      level: rawLevel,
      title: typeof rawTitle === "string" ? rawTitle.trim() : undefined,
      message: typeof rawMessage === "string" ? rawMessage : undefined,
      tags: tagsResult.value,
      metadata: metadataResult.value,
      silent: input.silent,
      dedupKey: typeof rawDedupKey === "string" ? rawDedupKey.trim() : undefined,
      dedupTtl: rawDedupTtl,
      link: linkResult.value,
      template: rawTemplate,
      vars: input.vars !== undefined ? varsResult.value : undefined,
    },
  };
}

export function validatePlainTextNotifyInput(
  rawBody: string,
  url: URL,
): Result<NotifyInput> {
  const queryMessage =
    url.searchParams.get("message") ??
    url.searchParams.get("msg") ??
    url.searchParams.get("text");
  const message = rawBody.trim().length > 0 ? rawBody.trim() : (queryMessage ?? "").trim();

  const rawTags = url.searchParams.get("tags");
  const tags =
    rawTags !== null && rawTags.trim().length > 0
      ? rawTags
          .split(",")
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
      : undefined;

  const silentParam = url.searchParams.get("silent");
  let silent: boolean | undefined;
  if (silentParam === "true" || silentParam === "1") {
    silent = true;
  } else if (silentParam === "false" || silentParam === "0") {
    silent = false;
  }

  const dedupTtlParam = url.searchParams.get("dedup_ttl");
  const dedupTtl = dedupTtlParam !== null ? Number(dedupTtlParam) : undefined;

  const candidate: Record<string, unknown> = {
    target: url.searchParams.get("target") ?? url.searchParams.get("channel") ?? undefined,
    project: url.searchParams.get("project") ?? undefined,
    level: url.searchParams.get("level") ?? undefined,
    title: url.searchParams.get("title") ?? undefined,
    message: message.length > 0 ? message : undefined,
    tags,
    silent,
    dedup_key: url.searchParams.get("dedup_key") ?? undefined,
    dedup_ttl: dedupTtl,
    template: url.searchParams.get("template") ?? undefined,
  };

  return validateNotifyInput(candidate);
}

export function validateTargetInput(
  input: unknown,
  overrideSlug?: string,
): Result<TargetInput> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  const slug = overrideSlug ?? input.slug;
  if (!isValidSlug(slug)) {
    return fail("invalid_slug");
  }

  const name = input.name;
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 100) {
    return fail("invalid_name");
  }

  const provider = input.provider;
  if (!isSupportedProvider(provider)) {
    return fail("invalid_provider");
  }

  const configResult = validateProviderConfig(provider, input.config);
  if (!configResult.ok) {
    return configResult;
  }

  let allowedLevels: NotifyLevel[] | undefined;
  if (input.allowed_levels !== undefined) {
    const levelsRes = validateLevelList(input.allowed_levels, "invalid_allowed_levels");
    if (!levelsRes.ok) {
      return levelsRes;
    }
    allowedLevels = levelsRes.value;
  }

  let silentLevels: NotifyLevel[] | undefined;
  if (input.silent_levels !== undefined) {
    const levelsRes = validateLevelList(input.silent_levels, "invalid_silent_levels");
    if (!levelsRes.ok) {
      return levelsRes;
    }
    silentLevels = levelsRes.value;
  }

  if (
    input.default_dedup_ttl !== undefined &&
    (typeof input.default_dedup_ttl !== "number" ||
      !Number.isInteger(input.default_dedup_ttl) ||
      input.default_dedup_ttl < 0 ||
      input.default_dedup_ttl > 86_400)
  ) {
    return fail("invalid_default_dedup_ttl");
  }

  if (input.is_default !== undefined && typeof input.is_default !== "boolean") {
    return fail("invalid_is_default");
  }

  if (input.enabled !== undefined && typeof input.enabled !== "boolean") {
    return fail("invalid_enabled");
  }

  return {
    ok: true,
    value: {
      slug,
      name: name.trim(),
      provider,
      config: configResult.value,
      allowed_levels: allowedLevels,
      silent_levels: silentLevels,
      default_dedup_ttl: input.default_dedup_ttl,
      is_default: input.is_default,
      enabled: input.enabled,
    },
  };
}

export function validateLegacyChannelCommand(input: unknown): Result<LegacyChannelCommand> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  if (input.action === "delete") {
    if (!isValidSlug(input.channel)) {
      return fail("invalid_channel");
    }
    return { ok: true, value: { action: "delete", channel: input.channel } };
  }

  if (input.action === "upsert") {
    if (!isValidSlug(input.channel)) {
      return fail("invalid_channel");
    }
    if (typeof input.chat_id !== "string" || input.chat_id.trim().length === 0) {
      return fail("invalid_chat_id");
    }
    if (typeof input.name !== "string" || input.name.trim().length === 0 || input.name.length > 100) {
      return fail("invalid_name");
    }

    let allowedLevels: NotifyLevel[] | undefined;
    if (input.allowed_levels !== undefined) {
      const res = validateLevelList(input.allowed_levels, "invalid_allowed_levels");
      if (!res.ok) {
        return res;
      }
      allowedLevels = res.value;
    }

    let silentLevels: NotifyLevel[] | undefined;
    if (input.silent_levels !== undefined) {
      const res = validateLevelList(input.silent_levels, "invalid_silent_levels");
      if (!res.ok) {
        return res;
      }
      silentLevels = res.value;
    }

    if (
      input.thread_id !== undefined &&
      (typeof input.thread_id !== "number" ||
        !Number.isInteger(input.thread_id) ||
        input.thread_id <= 0)
    ) {
      return fail("invalid_thread_id");
    }

    if (
      input.default_dedup_ttl !== undefined &&
      (typeof input.default_dedup_ttl !== "number" ||
        !Number.isInteger(input.default_dedup_ttl) ||
        input.default_dedup_ttl < 0 ||
        input.default_dedup_ttl > 86_400)
    ) {
      return fail("invalid_default_dedup_ttl");
    }

    if (input.is_default !== undefined && typeof input.is_default !== "boolean") {
      return fail("invalid_is_default");
    }

    return {
      ok: true,
      value: {
        action: "upsert",
        channel: input.channel,
        chat_id: input.chat_id.trim(),
        name: input.name.trim(),
        allowed_levels: allowedLevels,
        silent_levels: silentLevels,
        default_dedup_ttl: input.default_dedup_ttl,
        thread_id: input.thread_id,
        is_default: input.is_default,
      },
    };
  }

  return fail("invalid_action");
}

function validateAllowedTargets(value: unknown): Result<string[]> {
  if (!Array.isArray(value) || value.length === 0 || value.length > 64) {
    return fail("invalid_allowed_targets");
  }
  const list: string[] = [];
  for (const item of value) {
    if (item === "*" || isValidSlug(item)) {
      list.push(item);
    } else {
      return fail("invalid_allowed_targets");
    }
  }
  return { ok: true, value: [...new Set(list)] };
}

function validateIpAllowlist(value: unknown): Result<string[]> {
  if (!Array.isArray(value) || value.length > 64) {
    return fail("invalid_ip_allowlist");
  }
  const list: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.trim().length === 0 || item.length > 64) {
      return fail("invalid_ip_allowlist");
    }
    list.push(item.trim());
  }
  return { ok: true, value: [...new Set(list)] };
}

export function validateApiKeyCreateInput(input: unknown): Result<ApiKeyCreateInput> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  if (typeof input.name !== "string" || input.name.trim().length === 0 || input.name.length > 100) {
    return fail("invalid_name");
  }

  if (input.default_project !== undefined && input.default_project !== "" && !isValidProject(input.default_project)) {
    return fail("invalid_default_project");
  }

  if (input.default_target !== undefined && input.default_target !== "" && !isValidSlug(input.default_target)) {
    return fail("invalid_default_target");
  }

  let allowedTargets: string[] | undefined;
  if (input.allowed_targets !== undefined) {
    const res = validateAllowedTargets(input.allowed_targets);
    if (!res.ok) {
      return res;
    }
    allowedTargets = res.value;
  }

  let ipAllowlist: string[] | undefined;
  if (input.ip_allowlist !== undefined) {
    const res = validateIpAllowlist(input.ip_allowlist);
    if (!res.ok) {
      return res;
    }
    ipAllowlist = res.value;
  }

  if (input.allow_url_push !== undefined && typeof input.allow_url_push !== "boolean") {
    return fail("invalid_allow_url_push");
  }

  if (
    input.rate_limit_override !== undefined &&
    input.rate_limit_override !== null &&
    (typeof input.rate_limit_override !== "number" ||
      !Number.isInteger(input.rate_limit_override) ||
      input.rate_limit_override <= 0 ||
      input.rate_limit_override > 10_000)
  ) {
    return fail("invalid_rate_limit_override");
  }

  if (input.enabled !== undefined && typeof input.enabled !== "boolean") {
    return fail("invalid_enabled");
  }

  return {
    ok: true,
    value: {
      name: input.name.trim(),
      default_project:
        typeof input.default_project === "string" && input.default_project.length > 0
          ? input.default_project
          : undefined,
      default_target:
        typeof input.default_target === "string" && input.default_target.length > 0
          ? input.default_target
          : undefined,
      allowed_targets: allowedTargets,
      ip_allowlist: ipAllowlist,
      allow_url_push: input.allow_url_push,
      rate_limit_override:
        typeof input.rate_limit_override === "number" ? input.rate_limit_override : undefined,
      enabled: input.enabled,
    },
  };
}

export function validateApiKeyUpdateInput(input: unknown): Result<ApiKeyUpdateInput> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  const patch: ApiKeyUpdateInput = {};

  if (input.name !== undefined) {
    if (typeof input.name !== "string" || input.name.trim().length === 0 || input.name.length > 100) {
      return fail("invalid_name");
    }
    patch.name = input.name.trim();
  }

  if (input.default_project !== undefined) {
    if (input.default_project === null || input.default_project === "") {
      patch.default_project = null;
    } else if (isValidProject(input.default_project)) {
      patch.default_project = input.default_project;
    } else {
      return fail("invalid_default_project");
    }
  }

  if (input.default_target !== undefined) {
    if (input.default_target === null || input.default_target === "") {
      patch.default_target = null;
    } else if (isValidSlug(input.default_target)) {
      patch.default_target = input.default_target;
    } else {
      return fail("invalid_default_target");
    }
  }

  if (input.allowed_targets !== undefined) {
    const res = validateAllowedTargets(input.allowed_targets);
    if (!res.ok) {
      return res;
    }
    patch.allowed_targets = res.value;
  }

  if (input.ip_allowlist !== undefined) {
    const res = validateIpAllowlist(input.ip_allowlist);
    if (!res.ok) {
      return res;
    }
    patch.ip_allowlist = res.value;
  }

  if (input.allow_url_push !== undefined) {
    if (typeof input.allow_url_push !== "boolean") {
      return fail("invalid_allow_url_push");
    }
    patch.allow_url_push = input.allow_url_push;
  }

  if (input.rate_limit_override !== undefined) {
    if (input.rate_limit_override === null) {
      patch.rate_limit_override = null;
    } else if (
      typeof input.rate_limit_override === "number" &&
      Number.isInteger(input.rate_limit_override) &&
      input.rate_limit_override > 0 &&
      input.rate_limit_override <= 10_000
    ) {
      patch.rate_limit_override = input.rate_limit_override;
    } else {
      return fail("invalid_rate_limit_override");
    }
  }

  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") {
      return fail("invalid_enabled");
    }
    patch.enabled = input.enabled;
  }

  return { ok: true, value: patch };
}

export function validateRoutingRuleInput(input: unknown): Result<RoutingRuleInput> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  if (typeof input.name !== "string" || input.name.trim().length === 0 || input.name.length > 100) {
    return fail("invalid_name");
  }

  if (
    input.priority !== undefined &&
    (typeof input.priority !== "number" ||
      !Number.isInteger(input.priority) ||
      input.priority < 0 ||
      input.priority > 10_000)
  ) {
    return fail("invalid_priority");
  }

  let matchProject: string | null | undefined;
  if (input.match_project !== undefined) {
    if (input.match_project === null || input.match_project === "") {
      matchProject = null;
    } else if (
      typeof input.match_project === "string" &&
      RULE_PROJECT_PATTERN.test(input.match_project)
    ) {
      matchProject = input.match_project;
    } else {
      return fail("invalid_match_project");
    }
  }

  let matchLevels: NotifyLevel[] = [];
  if (input.match_levels !== undefined) {
    const res = validateLevelList(input.match_levels, "invalid_match_levels");
    if (!res.ok) {
      return res;
    }
    matchLevels = res.value;
  }

  const matchTagsRes = validateTags(input.match_tags);
  if (!matchTagsRes.ok) {
    return matchTagsRes;
  }

  if (
    !Array.isArray(input.target_slugs) ||
    input.target_slugs.length === 0 ||
    input.target_slugs.length > 16 ||
    !input.target_slugs.every((slug) => isValidSlug(slug))
  ) {
    return fail("invalid_target_slugs");
  }

  if (
    input.force_silent !== undefined &&
    input.force_silent !== null &&
    typeof input.force_silent !== "boolean"
  ) {
    return fail("invalid_force_silent");
  }

  if (input.stop_on_match !== undefined && typeof input.stop_on_match !== "boolean") {
    return fail("invalid_stop_on_match");
  }

  if (input.enabled !== undefined && typeof input.enabled !== "boolean") {
    return fail("invalid_enabled");
  }

  return {
    ok: true,
    value: {
      name: input.name.trim(),
      priority: input.priority,
      match_project: matchProject,
      match_levels: matchLevels,
      match_tags: matchTagsRes.value,
      target_slugs: [...new Set(input.target_slugs)],
      force_silent: input.force_silent,
      stop_on_match: input.stop_on_match,
      enabled: input.enabled,
    },
  };
}

export function validateTemplateInput(
  input: unknown,
  overrideSlug?: string,
): Result<TemplateInput> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  const slug = overrideSlug ?? input.slug;
  if (!isValidSlug(slug)) {
    return fail("invalid_slug");
  }

  if (typeof input.name !== "string" || input.name.trim().length === 0 || input.name.length > 100) {
    return fail("invalid_name");
  }

  if (input.default_level !== undefined && !isNotifyLevel(input.default_level)) {
    return fail("invalid_default_level");
  }

  if (
    typeof input.title_template !== "string" ||
    input.title_template.trim().length === 0 ||
    input.title_template.length > 200
  ) {
    return fail("invalid_title_template");
  }

  if (
    typeof input.message_template !== "string" ||
    input.message_template.trim().length === 0 ||
    input.message_template.length > 4000
  ) {
    return fail("invalid_message_template");
  }

  return {
    ok: true,
    value: {
      slug,
      name: input.name.trim(),
      default_level: input.default_level,
      title_template: input.title_template,
      message_template: input.message_template,
    },
  };
}

export function validateSettingsPatch(input: unknown): Result<SystemSettingsPatch> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }

  const patch: SystemSettingsPatch = {};

  if (input.rate_limit !== undefined) {
    if (!isRecord(input.rate_limit)) {
      return fail("invalid_rate_limit");
    }
    const { limit, window_seconds } = input.rate_limit;
    if (
      typeof limit !== "number" ||
      !Number.isInteger(limit) ||
      limit <= 0 ||
      limit > 10_000 ||
      typeof window_seconds !== "number" ||
      !Number.isInteger(window_seconds) ||
      window_seconds <= 0 ||
      window_seconds > 86_400
    ) {
      return fail("invalid_rate_limit");
    }
    patch.rate_limit = { limit, window_seconds };
  }

  if (input.quiet_hours !== undefined) {
    if (!isRecord(input.quiet_hours)) {
      return fail("invalid_quiet_hours");
    }
    const { enabled, start, end, timezone_offset_minutes, bypass_levels } = input.quiet_hours;
    if (
      typeof enabled !== "boolean" ||
      typeof start !== "string" ||
      !TIME_HHMM_PATTERN.test(start) ||
      typeof end !== "string" ||
      !TIME_HHMM_PATTERN.test(end) ||
      typeof timezone_offset_minutes !== "number" ||
      !Number.isInteger(timezone_offset_minutes) ||
      timezone_offset_minutes < -720 ||
      timezone_offset_minutes > 840
    ) {
      return fail("invalid_quiet_hours");
    }
    const bypassRes = validateLevelList(bypass_levels, "invalid_quiet_hours");
    if (!bypassRes.ok) {
      return bypassRes;
    }
    patch.quiet_hours = {
      enabled,
      start,
      end,
      timezone_offset_minutes,
      bypass_levels: bypassRes.value,
    };
  }

  if (input.retry_policy !== undefined) {
    if (!isRecord(input.retry_policy)) {
      return fail("invalid_retry_policy");
    }
    const { enabled, delays_seconds } = input.retry_policy;
    if (
      typeof enabled !== "boolean" ||
      !Array.isArray(delays_seconds) ||
      delays_seconds.length === 0 ||
      delays_seconds.length > 5 ||
      !delays_seconds.every(
        (d) => typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 3600,
      )
    ) {
      return fail("invalid_retry_policy");
    }
    patch.retry_policy = { enabled, delays_seconds };
  }

  if (input.dedup_policy !== undefined) {
    if (!isRecord(input.dedup_policy) || typeof input.dedup_policy.emit_summary !== "boolean") {
      return fail("invalid_dedup_policy");
    }
    patch.dedup_policy = { emit_summary: input.dedup_policy.emit_summary };
  }

  return { ok: true, value: patch };
}

export function parseDeliveryQuery(url: URL): Result<DeliveryQuery> {
  const project = url.searchParams.get("project") ?? undefined;
  const target = url.searchParams.get("target") ?? undefined;
  const levelParam = url.searchParams.get("level") ?? undefined;
  const outcomeParam = url.searchParams.get("outcome") ?? undefined;
  const keyId = url.searchParams.get("key_id") ?? undefined;

  if (levelParam !== undefined && !isNotifyLevel(levelParam)) {
    return fail("invalid_level");
  }

  if (
    outcomeParam !== undefined &&
    !(VALID_OUTCOMES as readonly string[]).includes(outcomeParam)
  ) {
    return fail("invalid_outcome");
  }

  const limitRaw = url.searchParams.get("limit");
  const offsetRaw = url.searchParams.get("offset");
  const limit = limitRaw !== null ? Number.parseInt(limitRaw, 10) : 50;
  const offset = offsetRaw !== null ? Number.parseInt(offsetRaw, 10) : 0;

  if (!Number.isFinite(limit) || limit < 1 || limit > 200) {
    return fail("invalid_limit");
  }
  if (!Number.isFinite(offset) || offset < 0) {
    return fail("invalid_offset");
  }

  return {
    ok: true,
    value: {
      project,
      target,
      level: levelParam,
      outcome: outcomeParam as DeliveryOutcome | undefined,
      keyId,
      limit,
      offset,
    },
  };
}

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,31}$/;

function isStrongPassword(password: string): boolean {
  if (password.length < 8 || password.length > 128) {
    return false;
  }
  return /[A-Za-z]/.test(password) && /\d/.test(password);
}

export function validateAdminSetupInput(
  input: unknown,
): Result<{ username: string; password: string; setupToken: string }> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }
  const { username, password, setup_token } = input;
  if (typeof username !== "string" || !USERNAME_PATTERN.test(username.trim())) {
    return fail("invalid_username");
  }
  if (typeof password !== "string" || !isStrongPassword(password)) {
    return fail("weak_password");
  }
  if (typeof setup_token !== "string" || setup_token.trim().length === 0) {
    return fail("invalid_setup_token");
  }
  return {
    ok: true,
    value: {
      username: username.trim(),
      password,
      setupToken: setup_token.trim(),
    },
  };
}

export function validateAdminLoginInput(
  input: unknown,
): Result<{ username: string; password: string; remember: boolean }> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }
  const { username, password, remember } = input;
  if (typeof username !== "string" || username.trim().length === 0 || username.length > 64) {
    return fail("invalid_credentials", 401);
  }
  if (typeof password !== "string" || password.length === 0 || password.length > 128) {
    return fail("invalid_credentials", 401);
  }
  if (remember !== undefined && typeof remember !== "boolean") {
    return fail("invalid_remember");
  }
  return {
    ok: true,
    value: {
      username: username.trim(),
      password,
      remember: remember ?? true,
    },
  };
}

export function validateAdminPasswordChangeInput(
  input: unknown,
): Result<{ currentPassword?: string; newPassword: string; newUsername?: string }> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }
  const { current_password, new_password, new_username } = input;
  if (current_password !== undefined && typeof current_password !== "string") {
    return fail("invalid_current_password");
  }
  if (typeof new_password !== "string" || !isStrongPassword(new_password)) {
    return fail("weak_password");
  }
  if (
    new_username !== undefined &&
    new_username !== "" &&
    (typeof new_username !== "string" || !USERNAME_PATTERN.test(new_username.trim()))
  ) {
    return fail("invalid_username");
  }
  return {
    ok: true,
    value: {
      currentPassword: typeof current_password === "string" ? current_password : undefined,
      newPassword: new_password,
      newUsername:
        typeof new_username === "string" && new_username.trim().length > 0
          ? new_username.trim()
          : undefined,
    },
  };
}

export function validateAdminResetPasswordInput(
  input: unknown,
): Result<{ masterToken: string; newPassword: string; newUsername?: string }> {
  if (!isRecord(input)) {
    return fail("invalid_json");
  }
  const { master_token, new_password, new_username } = input;
  if (typeof master_token !== "string" || master_token.trim().length === 0) {
    return fail("invalid_master_token", 401);
  }
  if (typeof new_password !== "string" || !isStrongPassword(new_password)) {
    return fail("weak_password");
  }
  if (
    new_username !== undefined &&
    new_username !== "" &&
    (typeof new_username !== "string" || !USERNAME_PATTERN.test(new_username.trim()))
  ) {
    return fail("invalid_username");
  }
  return {
    ok: true,
    value: {
      masterToken: master_token.trim(),
      newPassword: new_password,
      newUsername:
        typeof new_username === "string" && new_username.trim().length > 0
          ? new_username.trim()
          : undefined,
    },
  };
}
