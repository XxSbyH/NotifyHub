import type {
  AdminSessionRecord,
  AdminUserRecord,
  ApiKeyCreateInput,
  ApiKeyRecord,
  ApiKeyUpdateInput,
  AppEnv,
  DeliveryOutcome,
  DeliveryQuery,
  DeliveryRecord,
  DeliveryWriteInput,
  DiscoveredProjectRecord,
  NotifyLevel,
  OverviewStats,
  ProviderType,
  PublicAdminSessionRecord,
  PublicApiKeyRecord,
  Result,
  RoutingRuleInput,
  RoutingRuleRecord,
  SystemSettings,
  SystemSettingsPatch,
  TargetConfig,
  TargetInput,
  TargetRecord,
  TemplateInput,
  TemplateRecord,
  WebhookTargetConfig,
} from "./types";
import { API_VERSION, SCHEMA_VERSION } from "./version";

export const ALL_NOTIFY_LEVELS: readonly NotifyLevel[] = [
  "debug",
  "info",
  "success",
  "warning",
  "error",
  "critical",
];

export const DEFAULT_SILENT_LEVELS: readonly NotifyLevel[] = ["debug", "info"];

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  rate_limit: {
    limit: 60,
    window_seconds: 60,
  },
  quiet_hours: {
    enabled: false,
    start: "23:00",
    end: "08:00",
    timezone_offset_minutes: 480,
    bypass_levels: ["error", "critical"],
  },
  retry_policy: {
    enabled: true,
    delays_seconds: [10, 30, 120],
  },
  dedup_policy: {
    emit_summary: true,
  },
};

function fail<T>(error: string, code = 500): Result<T> {
  return { ok: false, error, code };
}

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface TargetRow {
  id: string;
  slug: string;
  name: string;
  provider: string;
  config_json: string;
  allowed_levels_json: string;
  silent_levels_json: string;
  default_dedup_ttl: number;
  is_default: number;
  enabled: number;
  created_at: number;
  updated_at: number;
}

interface ApiKeyRow {
  id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  default_project: string | null;
  default_target: string | null;
  allowed_targets_json: string;
  ip_allowlist_json: string;
  allow_url_push: number;
  rate_limit_override: number | null;
  enabled: number;
  created_at: number;
  updated_at: number;
}

interface RoutingRuleRow {
  id: string;
  name: string;
  priority: number;
  match_project: string | null;
  match_levels_json: string;
  match_tags_json: string;
  target_slugs_json: string;
  force_silent: number | null;
  stop_on_match: number;
  enabled: number;
  created_at: number;
  updated_at: number;
}

interface TemplateRow {
  id: string;
  slug: string;
  name: string;
  default_level: string;
  title_template: string;
  message_template: string;
  created_at: number;
  updated_at: number;
}

interface DiscoveredProjectRow {
  project: string;
  first_seen_at: number;
  last_seen_at: number;
  total_count: number;
  last_level: string;
  last_target: string | null;
}

interface DeliveryRow {
  id: number;
  request_id: string;
  project: string | null;
  target_slug: string;
  provider: string;
  level: string;
  auth_method: string;
  key_id: string | null;
  outcome: string;
  status_code: number;
  external_message_id: string | null;
  fallback_plain: number;
  retry_count: number;
  error_code: string | null;
  duration_ms: number;
  created_at: number;
}

interface SettingRow {
  key: string;
  value_json: string;
}

function mapTargetRow(row: TargetRow): TargetRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    provider: row.provider as ProviderType,
    config: parseJsonSafe<TargetConfig>(row.config_json, { chat_id: "" }),
    allowed_levels: parseJsonSafe<NotifyLevel[]>(row.allowed_levels_json, [...ALL_NOTIFY_LEVELS]),
    silent_levels: parseJsonSafe<NotifyLevel[]>(row.silent_levels_json, [...DEFAULT_SILENT_LEVELS]),
    default_dedup_ttl: row.default_dedup_ttl,
    is_default: row.is_default === 1,
    enabled: row.enabled === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function sanitizeTargetForAdmin(
  target: TargetRecord,
): Omit<TargetRecord, "config"> & { config: Record<string, unknown>; has_secret?: boolean } {
  if (target.provider === "webhook") {
    const cfg = target.config as WebhookTargetConfig;
    const { secret, ...rest } = cfg;
    return {
      ...target,
      config: rest,
      has_secret: typeof secret === "string" && secret.length > 0,
    };
  }
  return {
    ...target,
    config: { ...target.config },
  };
}

function mapApiKeyRow(row: ApiKeyRow): ApiKeyRecord {
  return {
    id: row.id,
    name: row.name,
    key_prefix: row.key_prefix,
    key_hash: row.key_hash,
    default_project: row.default_project ?? undefined,
    default_target: row.default_target ?? undefined,
    allowed_targets: parseJsonSafe<string[]>(row.allowed_targets_json, ["*"]),
    ip_allowlist: parseJsonSafe<string[]>(row.ip_allowlist_json, []),
    allow_url_push: row.allow_url_push === 1,
    rate_limit_override: row.rate_limit_override ?? undefined,
    enabled: row.enabled === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function toPublicApiKey(record: ApiKeyRecord): PublicApiKeyRecord {
  const { key_hash: _ignored, ...rest } = record;
  return rest;
}

function mapRoutingRuleRow(row: RoutingRuleRow): RoutingRuleRecord {
  return {
    id: row.id,
    name: row.name,
    priority: row.priority,
    match_project: row.match_project ?? undefined,
    match_levels: parseJsonSafe<NotifyLevel[]>(row.match_levels_json, []),
    match_tags: parseJsonSafe<string[]>(row.match_tags_json, []),
    target_slugs: parseJsonSafe<string[]>(row.target_slugs_json, []),
    force_silent: row.force_silent === null ? undefined : row.force_silent === 1,
    stop_on_match: row.stop_on_match === 1,
    enabled: row.enabled === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapTemplateRow(row: TemplateRow): TemplateRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    default_level: row.default_level as NotifyLevel,
    title_template: row.title_template,
    message_template: row.message_template,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapDiscoveredProjectRow(row: DiscoveredProjectRow): DiscoveredProjectRecord {
  return {
    project: row.project,
    first_seen_at: row.first_seen_at,
    last_seen_at: row.last_seen_at,
    total_count: row.total_count,
    last_level: row.last_level as NotifyLevel,
    last_target: row.last_target ?? undefined,
  };
}

function mapDeliveryRow(row: DeliveryRow): DeliveryRecord {
  return {
    id: row.id,
    request_id: row.request_id,
    project: row.project ?? undefined,
    target_slug: row.target_slug,
    provider: row.provider as ProviderType,
    level: row.level as NotifyLevel,
    auth_method: row.auth_method as DeliveryRecord["auth_method"],
    key_id: row.key_id ?? undefined,
    outcome: row.outcome as DeliveryOutcome,
    status_code: row.status_code,
    external_message_id: row.external_message_id ?? undefined,
    fallback_plain: row.fallback_plain === 1,
    retry_count: row.retry_count,
    error_code: row.error_code ?? undefined,
    duration_ms: row.duration_ms,
    created_at: row.created_at,
  };
}

// ==================== Targets ====================

export async function listTargets(db: D1Database): Promise<Result<TargetRecord[]>> {
  try {
    const result = await db
      .prepare("SELECT * FROM targets ORDER BY is_default DESC, slug ASC")
      .all<TargetRow>();
    return { ok: true, value: result.results.map(mapTargetRow) };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function getTargetBySlug(
  db: D1Database,
  slug: string,
): Promise<Result<TargetRecord | null>> {
  try {
    const row = await db
      .prepare("SELECT * FROM targets WHERE slug = ?")
      .bind(slug)
      .first<TargetRow>();
    return { ok: true, value: row ? mapTargetRow(row) : null };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function getDefaultTarget(db: D1Database): Promise<Result<TargetRecord | null>> {
  try {
    const row = await db
      .prepare("SELECT * FROM targets WHERE is_default = 1 AND enabled = 1 LIMIT 1")
      .first<TargetRow>();
    return { ok: true, value: row ? mapTargetRow(row) : null };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function upsertTarget(
  db: D1Database,
  input: TargetInput,
): Promise<Result<TargetRecord>> {
  try {
    const now = Date.now();
    const existing = await db
      .prepare("SELECT * FROM targets WHERE slug = ?")
      .bind(input.slug)
      .first<TargetRow>();

    // Preserve existing webhook secret if omitted on update
    let finalConfig: TargetConfig = input.config;
    if (
      input.provider === "webhook" &&
      existing !== null &&
      existing.provider === "webhook"
    ) {
      const incoming = input.config as WebhookTargetConfig;
      const prev = parseJsonSafe<WebhookTargetConfig>(existing.config_json, { url: "" });
      if (incoming.secret === undefined && prev.secret !== undefined) {
        finalConfig = { ...incoming, secret: prev.secret };
      }
    }

    const id = existing ? existing.id : `tgt_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const createdAt = existing ? existing.created_at : now;
    const allowedLevels = [...new Set(input.allowed_levels ?? [...ALL_NOTIFY_LEVELS])];
    const silentLevels = [...new Set(input.silent_levels ?? [...DEFAULT_SILENT_LEVELS])];
    const defaultDedupTtl = input.default_dedup_ttl ?? 0;
    const enabled = input.enabled ?? true;

    // Auto-set default if this is the very first target and caller didn't explicitly disable is_default
    let isDefault = input.is_default ?? (existing ? existing.is_default === 1 : false);
    if (input.is_default === undefined && existing === null) {
      const countRow = await db.prepare("SELECT COUNT(*) AS cnt FROM targets").first<{ cnt: number }>();
      if ((countRow?.cnt ?? 0) === 0) {
        isDefault = true;
      }
    }

    const statements: D1PreparedStatement[] = [];
    if (isDefault) {
      statements.push(
        db.prepare("UPDATE targets SET is_default = 0, updated_at = ? WHERE slug != ?").bind(now, input.slug),
      );
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO targets (
            id, slug, name, provider, config_json, allowed_levels_json, silent_levels_json,
            default_dedup_ttl, is_default, enabled, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(slug) DO UPDATE SET
            name = excluded.name,
            provider = excluded.provider,
            config_json = excluded.config_json,
            allowed_levels_json = excluded.allowed_levels_json,
            silent_levels_json = excluded.silent_levels_json,
            default_dedup_ttl = excluded.default_dedup_ttl,
            is_default = excluded.is_default,
            enabled = excluded.enabled,
            updated_at = excluded.updated_at`,
        )
        .bind(
          id,
          input.slug,
          input.name,
          input.provider,
          JSON.stringify(finalConfig),
          JSON.stringify(allowedLevels),
          JSON.stringify(silentLevels),
          defaultDedupTtl,
          isDefault ? 1 : 0,
          enabled ? 1 : 0,
          createdAt,
          now,
        ),
    );

    await db.batch(statements);

    return {
      ok: true,
      value: {
        id,
        slug: input.slug,
        name: input.name,
        provider: input.provider,
        config: finalConfig,
        allowed_levels: allowedLevels,
        silent_levels: silentLevels,
        default_dedup_ttl: defaultDedupTtl,
        is_default: isDefault,
        enabled,
        created_at: createdAt,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function deleteTarget(db: D1Database, slug: string): Promise<Result<boolean>> {
  try {
    const res = await db.prepare("DELETE FROM targets WHERE slug = ?").bind(slug).run();
    return { ok: true, value: (res.meta.changes ?? 0) > 0 };
  } catch {
    return fail("db_write_failed", 500);
  }
}

// ==================== API Keys ====================

export async function listApiKeys(db: D1Database): Promise<Result<PublicApiKeyRecord[]>> {
  try {
    const res = await db
      .prepare("SELECT * FROM api_keys ORDER BY created_at DESC")
      .all<ApiKeyRow>();
    return { ok: true, value: res.results.map((r) => toPublicApiKey(mapApiKeyRow(r))) };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function getApiKeyByHash(
  db: D1Database,
  keyHash: string,
): Promise<Result<ApiKeyRecord | null>> {
  try {
    const row = await db
      .prepare("SELECT * FROM api_keys WHERE key_hash = ?")
      .bind(keyHash)
      .first<ApiKeyRow>();
    return { ok: true, value: row ? mapApiKeyRow(row) : null };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function getApiKeyById(
  db: D1Database,
  id: string,
): Promise<Result<ApiKeyRecord | null>> {
  try {
    const row = await db
      .prepare("SELECT * FROM api_keys WHERE id = ?")
      .bind(id)
      .first<ApiKeyRow>();
    return { ok: true, value: row ? mapApiKeyRow(row) : null };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function createApiKey(
  db: D1Database,
  input: ApiKeyCreateInput,
  keyPrefix: string,
  keyHash: string,
): Promise<Result<PublicApiKeyRecord>> {
  try {
    const now = Date.now();
    const id = `key_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const allowedTargets = [...new Set(input.allowed_targets ?? ["*"])];
    const ipAllowlist = [...new Set(input.ip_allowlist ?? [])];
    const allowUrlPush = input.allow_url_push ?? false;
    const enabled = input.enabled ?? true;

    await db
      .prepare(
        `INSERT INTO api_keys (
          id, name, key_prefix, key_hash, default_project, default_target,
          allowed_targets_json, ip_allowlist_json, allow_url_push,
          rate_limit_override, enabled, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.name,
        keyPrefix,
        keyHash,
        input.default_project ?? null,
        input.default_target ?? null,
        JSON.stringify(allowedTargets),
        JSON.stringify(ipAllowlist),
        allowUrlPush ? 1 : 0,
        input.rate_limit_override ?? null,
        enabled ? 1 : 0,
        now,
        now,
      )
      .run();

    return {
      ok: true,
      value: {
        id,
        name: input.name,
        key_prefix: keyPrefix,
        default_project: input.default_project,
        default_target: input.default_target,
        allowed_targets: allowedTargets,
        ip_allowlist: ipAllowlist,
        allow_url_push: allowUrlPush,
        rate_limit_override: input.rate_limit_override,
        enabled,
        created_at: now,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function updateApiKey(
  db: D1Database,
  id: string,
  patch: ApiKeyUpdateInput,
): Promise<Result<PublicApiKeyRecord | null>> {
  try {
    const existingRes = await getApiKeyById(db, id);
    if (!existingRes.ok) {
      return existingRes;
    }
    if (existingRes.value === null) {
      return { ok: true, value: null };
    }

    const prev = existingRes.value;
    const now = Date.now();
    const next: ApiKeyRecord = {
      ...prev,
      name: patch.name ?? prev.name,
      default_project:
        patch.default_project === undefined
          ? prev.default_project
          : patch.default_project ?? undefined,
      default_target:
        patch.default_target === undefined
          ? prev.default_target
          : patch.default_target ?? undefined,
      allowed_targets:
        patch.allowed_targets !== undefined
          ? [...new Set(patch.allowed_targets)]
          : prev.allowed_targets,
      ip_allowlist:
        patch.ip_allowlist !== undefined ? [...new Set(patch.ip_allowlist)] : prev.ip_allowlist,
      allow_url_push: patch.allow_url_push ?? prev.allow_url_push,
      rate_limit_override:
        patch.rate_limit_override === undefined
          ? prev.rate_limit_override
          : patch.rate_limit_override ?? undefined,
      enabled: patch.enabled ?? prev.enabled,
      updated_at: now,
    };

    await db
      .prepare(
        `UPDATE api_keys SET
          name = ?,
          default_project = ?,
          default_target = ?,
          allowed_targets_json = ?,
          ip_allowlist_json = ?,
          allow_url_push = ?,
          rate_limit_override = ?,
          enabled = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .bind(
        next.name,
        next.default_project ?? null,
        next.default_target ?? null,
        JSON.stringify(next.allowed_targets),
        JSON.stringify(next.ip_allowlist),
        next.allow_url_push ? 1 : 0,
        next.rate_limit_override ?? null,
        next.enabled ? 1 : 0,
        now,
        id,
      )
      .run();

    return { ok: true, value: toPublicApiKey(next) };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function deleteApiKey(db: D1Database, id: string): Promise<Result<boolean>> {
  try {
    const res = await db.prepare("DELETE FROM api_keys WHERE id = ?").bind(id).run();
    return { ok: true, value: (res.meta.changes ?? 0) > 0 };
  } catch {
    return fail("db_write_failed", 500);
  }
}

// ==================== Routing Rules ====================

export async function listRoutingRules(db: D1Database): Promise<Result<RoutingRuleRecord[]>> {
  try {
    const res = await db
      .prepare("SELECT * FROM routing_rules ORDER BY priority ASC, created_at ASC")
      .all<RoutingRuleRow>();
    return { ok: true, value: res.results.map(mapRoutingRuleRow) };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function listEnabledRoutingRules(db: D1Database): Promise<Result<RoutingRuleRecord[]>> {
  try {
    const res = await db
      .prepare("SELECT * FROM routing_rules WHERE enabled = 1 ORDER BY priority ASC, created_at ASC")
      .all<RoutingRuleRow>();
    return { ok: true, value: res.results.map(mapRoutingRuleRow) };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function createRoutingRule(
  db: D1Database,
  input: RoutingRuleInput,
): Promise<Result<RoutingRuleRecord>> {
  try {
    const now = Date.now();
    const id = `rule_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const priority = input.priority ?? 100;
    const matchProject = input.match_project ?? undefined;
    const matchLevels = [...new Set(input.match_levels ?? [])];
    const matchTags = [...new Set(input.match_tags ?? [])];
    const targetSlugs = [...new Set(input.target_slugs)];
    const forceSilent = input.force_silent ?? undefined;
    const stopOnMatch = input.stop_on_match ?? true;
    const enabled = input.enabled ?? true;

    await db
      .prepare(
        `INSERT INTO routing_rules (
          id, name, priority, match_project, match_levels_json, match_tags_json,
          target_slugs_json, force_silent, stop_on_match, enabled, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.name,
        priority,
        matchProject ?? null,
        JSON.stringify(matchLevels),
        JSON.stringify(matchTags),
        JSON.stringify(targetSlugs),
        forceSilent === undefined ? null : forceSilent ? 1 : 0,
        stopOnMatch ? 1 : 0,
        enabled ? 1 : 0,
        now,
        now,
      )
      .run();

    return {
      ok: true,
      value: {
        id,
        name: input.name,
        priority,
        match_project: matchProject,
        match_levels: matchLevels,
        match_tags: matchTags,
        target_slugs: targetSlugs,
        force_silent: forceSilent,
        stop_on_match: stopOnMatch,
        enabled,
        created_at: now,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function updateRoutingRule(
  db: D1Database,
  id: string,
  input: RoutingRuleInput,
): Promise<Result<RoutingRuleRecord | null>> {
  try {
    const existing = await db
      .prepare("SELECT * FROM routing_rules WHERE id = ?")
      .bind(id)
      .first<RoutingRuleRow>();
    if (!existing) {
      return { ok: true, value: null };
    }

    const now = Date.now();
    const priority = input.priority ?? existing.priority;
    const matchProject =
      input.match_project === undefined
        ? existing.match_project ?? undefined
        : input.match_project ?? undefined;
    const matchLevels = [...new Set(input.match_levels ?? [])];
    const matchTags = [...new Set(input.match_tags ?? [])];
    const targetSlugs = [...new Set(input.target_slugs)];
    const forceSilent =
      input.force_silent === undefined
        ? existing.force_silent === null
          ? undefined
          : existing.force_silent === 1
        : input.force_silent ?? undefined;
    const stopOnMatch = input.stop_on_match ?? existing.stop_on_match === 1;
    const enabled = input.enabled ?? existing.enabled === 1;

    await db
      .prepare(
        `UPDATE routing_rules SET
          name = ?,
          priority = ?,
          match_project = ?,
          match_levels_json = ?,
          match_tags_json = ?,
          target_slugs_json = ?,
          force_silent = ?,
          stop_on_match = ?,
          enabled = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .bind(
        input.name,
        priority,
        matchProject ?? null,
        JSON.stringify(matchLevels),
        JSON.stringify(matchTags),
        JSON.stringify(targetSlugs),
        forceSilent === undefined ? null : forceSilent ? 1 : 0,
        stopOnMatch ? 1 : 0,
        enabled ? 1 : 0,
        now,
        id,
      )
      .run();

    return {
      ok: true,
      value: {
        id,
        name: input.name,
        priority,
        match_project: matchProject,
        match_levels: matchLevels,
        match_tags: matchTags,
        target_slugs: targetSlugs,
        force_silent: forceSilent,
        stop_on_match: stopOnMatch,
        enabled,
        created_at: existing.created_at,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function deleteRoutingRule(db: D1Database, id: string): Promise<Result<boolean>> {
  try {
    const res = await db.prepare("DELETE FROM routing_rules WHERE id = ?").bind(id).run();
    return { ok: true, value: (res.meta.changes ?? 0) > 0 };
  } catch {
    return fail("db_write_failed", 500);
  }
}

// ==================== Templates ====================

export async function listTemplates(db: D1Database): Promise<Result<TemplateRecord[]>> {
  try {
    const res = await db.prepare("SELECT * FROM templates ORDER BY slug ASC").all<TemplateRow>();
    return { ok: true, value: res.results.map(mapTemplateRow) };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function getTemplateBySlug(
  db: D1Database,
  slug: string,
): Promise<Result<TemplateRecord | null>> {
  try {
    const row = await db
      .prepare("SELECT * FROM templates WHERE slug = ?")
      .bind(slug)
      .first<TemplateRow>();
    return { ok: true, value: row ? mapTemplateRow(row) : null };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function upsertTemplate(
  db: D1Database,
  input: TemplateInput,
): Promise<Result<TemplateRecord>> {
  try {
    const now = Date.now();
    const existing = await db
      .prepare("SELECT * FROM templates WHERE slug = ?")
      .bind(input.slug)
      .first<TemplateRow>();
    const id = existing ? existing.id : `tpl_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const createdAt = existing ? existing.created_at : now;
    const defaultLevel = input.default_level ?? "info";

    await db
      .prepare(
        `INSERT INTO templates (
          id, slug, name, default_level, title_template, message_template, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET
          name = excluded.name,
          default_level = excluded.default_level,
          title_template = excluded.title_template,
          message_template = excluded.message_template,
          updated_at = excluded.updated_at`,
      )
      .bind(
        id,
        input.slug,
        input.name,
        defaultLevel,
        input.title_template,
        input.message_template,
        createdAt,
        now,
      )
      .run();

    return {
      ok: true,
      value: {
        id,
        slug: input.slug,
        name: input.name,
        default_level: defaultLevel,
        title_template: input.title_template,
        message_template: input.message_template,
        created_at: createdAt,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function deleteTemplate(db: D1Database, slug: string): Promise<Result<boolean>> {
  try {
    const res = await db.prepare("DELETE FROM templates WHERE slug = ?").bind(slug).run();
    return { ok: true, value: (res.meta.changes ?? 0) > 0 };
  } catch {
    return fail("db_write_failed", 500);
  }
}

// ==================== Discovered Projects ====================

export async function recordDiscoveredProject(
  db: D1Database,
  project: string,
  level: NotifyLevel,
  lastTarget?: string,
): Promise<void> {
  try {
    const now = Date.now();
    await db
      .prepare(
        `INSERT INTO discovered_projects (project, first_seen_at, last_seen_at, total_count, last_level, last_target)
         VALUES (?, ?, ?, 1, ?, ?)
         ON CONFLICT(project) DO UPDATE SET
           last_seen_at = excluded.last_seen_at,
           total_count = discovered_projects.total_count + 1,
           last_level = excluded.last_level,
           last_target = COALESCE(excluded.last_target, discovered_projects.last_target)`,
      )
      .bind(project, now, now, level, lastTarget ?? null)
      .run();
  } catch {
    // Non-critical telemetry; never fail main request
  }
}

export async function listDiscoveredProjects(
  db: D1Database,
): Promise<Result<DiscoveredProjectRecord[]>> {
  try {
    const res = await db
      .prepare("SELECT * FROM discovered_projects ORDER BY last_seen_at DESC LIMIT 200")
      .all<DiscoveredProjectRow>();
    return { ok: true, value: res.results.map(mapDiscoveredProjectRow) };
  } catch {
    return fail("db_read_failed", 500);
  }
}

// ==================== Settings ====================

export async function getSystemSettings(db: D1Database): Promise<SystemSettings> {
  try {
    const res = await db.prepare("SELECT key, value_json FROM settings").all<SettingRow>();
    const map = new Map<string, string>();
    for (const row of res.results) {
      map.set(row.key, row.value_json);
    }

    return {
      rate_limit: parseJsonSafe(
        map.get("rate_limit") ?? "",
        DEFAULT_SYSTEM_SETTINGS.rate_limit,
      ),
      quiet_hours: parseJsonSafe(
        map.get("quiet_hours") ?? "",
        DEFAULT_SYSTEM_SETTINGS.quiet_hours,
      ),
      retry_policy: parseJsonSafe(
        map.get("retry_policy") ?? "",
        DEFAULT_SYSTEM_SETTINGS.retry_policy,
      ),
      dedup_policy: parseJsonSafe(
        map.get("dedup_policy") ?? "",
        DEFAULT_SYSTEM_SETTINGS.dedup_policy,
      ),
    };
  } catch {
    return { ...DEFAULT_SYSTEM_SETTINGS };
  }
}

export async function updateSystemSettings(
  db: D1Database,
  patch: SystemSettingsPatch,
): Promise<Result<SystemSettings>> {
  try {
    const now = Date.now();
    const statements: D1PreparedStatement[] = [];

    if (patch.rate_limit !== undefined) {
      statements.push(
        db
          .prepare(
            "INSERT INTO settings (key, value_json, updated_at) VALUES ('rate_limit', ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
          )
          .bind(JSON.stringify(patch.rate_limit), now),
      );
    }
    if (patch.quiet_hours !== undefined) {
      statements.push(
        db
          .prepare(
            "INSERT INTO settings (key, value_json, updated_at) VALUES ('quiet_hours', ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
          )
          .bind(JSON.stringify(patch.quiet_hours), now),
      );
    }
    if (patch.retry_policy !== undefined) {
      statements.push(
        db
          .prepare(
            "INSERT INTO settings (key, value_json, updated_at) VALUES ('retry_policy', ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
          )
          .bind(JSON.stringify(patch.retry_policy), now),
      );
    }
    if (patch.dedup_policy !== undefined) {
      statements.push(
        db
          .prepare(
            "INSERT INTO settings (key, value_json, updated_at) VALUES ('dedup_policy', ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
          )
          .bind(JSON.stringify(patch.dedup_policy), now),
      );
    }

    if (statements.length > 0) {
      await db.batch(statements);
    }

    return { ok: true, value: await getSystemSettings(db) };
  } catch {
    return fail("db_write_failed", 500);
  }
}

// ==================== Deliveries & Overview ====================

export async function insertDelivery(db: D1Database, input: DeliveryWriteInput): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO deliveries (
          request_id, project, target_slug, provider, level, auth_method, key_id,
          outcome, status_code, external_message_id, fallback_plain, retry_count,
          error_code, duration_ms, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        input.request_id,
        input.project ?? null,
        input.target_slug,
        input.provider,
        input.level,
        input.auth_method,
        input.key_id ?? null,
        input.outcome,
        input.status_code,
        input.external_message_id ?? null,
        input.fallback_plain ? 1 : 0,
        input.retry_count ?? 0,
        input.error_code ?? null,
        input.duration_ms,
        input.created_at ?? Date.now(),
      )
      .run();
  } catch {
    // Audit logging never crashes delivery
  }
}

export async function queryDeliveries(
  db: D1Database,
  query: DeliveryQuery,
): Promise<Result<{ items: DeliveryRecord[]; total: number }>> {
  try {
    const clauses: string[] = [];
    const bindings: unknown[] = [];

    if (query.project) {
      clauses.push("project = ?");
      bindings.push(query.project);
    }
    if (query.target) {
      clauses.push("target_slug = ?");
      bindings.push(query.target);
    }
    if (query.level) {
      clauses.push("level = ?");
      bindings.push(query.level);
    }
    if (query.outcome) {
      clauses.push("outcome = ?");
      bindings.push(query.outcome);
    }
    if (query.keyId) {
      clauses.push("key_id = ?");
      bindings.push(query.keyId);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

    const countRow = await db
      .prepare(`SELECT COUNT(*) AS total FROM deliveries ${where}`)
      .bind(...bindings)
      .first<{ total: number }>();

    const rows = await db
      .prepare(`SELECT * FROM deliveries ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(...bindings, query.limit, query.offset)
      .all<DeliveryRow>();

    return {
      ok: true,
      value: {
        items: rows.results.map(mapDeliveryRow),
        total: countRow?.total ?? 0,
      },
    };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function getOverviewStats(
  env: AppEnv,
  version: string,
): Promise<Result<OverviewStats>> {
  try {
    const now = Date.now();
    const since24h = now - 24 * 60 * 60 * 1000;
    const since7d = now - 7 * 24 * 60 * 60 * 1000;

    const [
      targetsCount,
      enabledTargetsCount,
      keysCount,
      rulesCount,
      templatesCount,
      projectsCount,
      summary24h,
      recent7d,
    ] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS c FROM targets").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM targets WHERE enabled = 1").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM api_keys").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM routing_rules").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM templates").first<{ c: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS c FROM discovered_projects").first<{ c: number }>(),
      env.DB.prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN outcome = 'sent' THEN 1 ELSE 0 END) AS sent,
          SUM(CASE WHEN outcome = 'filtered' THEN 1 ELSE 0 END) AS filtered,
          SUM(CASE WHEN outcome = 'deduplicated' THEN 1 ELSE 0 END) AS deduplicated,
          SUM(CASE WHEN outcome = 'retrying' THEN 1 ELSE 0 END) AS retrying,
          SUM(CASE WHEN outcome = 'failed' THEN 1 ELSE 0 END) AS failed,
          AVG(duration_ms) AS avg_duration
        FROM deliveries WHERE created_at >= ?`,
      )
        .bind(since24h)
        .first<{
          total: number;
          sent: number | null;
          filtered: number | null;
          deduplicated: number | null;
          retrying: number | null;
          failed: number | null;
          avg_duration: number | null;
        }>(),
      env.DB.prepare("SELECT outcome, created_at FROM deliveries WHERE created_at >= ?")
        .bind(since7d)
        .all<{ outcome: string; created_at: number }>(),
    ]);

    const buckets = new Map<string, { sent: number; failed: number; suppressed: number }>();
    for (let i = 6; i >= 0; i -= 1) {
      const dayStr = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
      buckets.set(dayStr, { sent: 0, failed: 0, suppressed: 0 });
    }

    for (const row of recent7d.results) {
      const dayStr = new Date(row.created_at).toISOString().slice(0, 10);
      const bucket = buckets.get(dayStr);
      if (!bucket) {
        continue;
      }
      if (row.outcome === "sent") {
        bucket.sent += 1;
      } else if (row.outcome === "failed" || row.outcome === "retrying") {
        bucket.failed += 1;
      } else {
        bucket.suppressed += 1;
      }
    }

    const trend = [...buckets.entries()].map(([day, values]) => ({
      day,
      ...values,
    }));

    return {
      ok: true,
      value: {
        version,
        api_version: API_VERSION,
        schema_version: SCHEMA_VERSION,
        counts: {
          targets: targetsCount?.c ?? 0,
          enabled_targets: enabledTargetsCount?.c ?? 0,
          keys: keysCount?.c ?? 0,
          rules: rulesCount?.c ?? 0,
          templates: templatesCount?.c ?? 0,
          projects: projectsCount?.c ?? 0,
        },
        deliveries_24h: {
          total: summary24h?.total ?? 0,
          sent: summary24h?.sent ?? 0,
          filtered: summary24h?.filtered ?? 0,
          deduplicated: summary24h?.deduplicated ?? 0,
          retrying: summary24h?.retrying ?? 0,
          failed: summary24h?.failed ?? 0,
          avg_duration_ms: Math.round(summary24h?.avg_duration ?? 0),
        },
        deliveries_7d_trend: trend,
        bindings: {
          db: Boolean(env.DB),
          durable_object: Boolean(env.NOTIFY_STATE),
          bot_token_configured: typeof env.BOT_TOKEN === "string" && env.BOT_TOKEN.length > 0,
        },
      },
    };
  } catch {
    return fail("db_read_failed", 500);
  }
}

// ==================== Single-Admin Account & Sessions ====================

interface AdminUserRow {
  id: number;
  username: string;
  password_hash: string;
  created_at: number;
  updated_at: number;
}

interface AdminSessionRow {
  id: string;
  token_hash: string;
  username: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: number;
  created_at: number;
}

function mapAdminSessionRow(row: AdminSessionRow): AdminSessionRecord {
  return {
    id: row.id,
    token_hash: row.token_hash,
    username: row.username,
    ip_address: row.ip_address ?? undefined,
    user_agent: row.user_agent ?? undefined,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}

export async function getAdminUser(db: D1Database): Promise<Result<AdminUserRecord | null>> {
  try {
    const row = await db
      .prepare("SELECT id, username, password_hash, created_at, updated_at FROM admin_users WHERE id = 1")
      .first<AdminUserRow>();
    if (!row) {
      return { ok: true, value: null };
    }
    return {
      ok: true,
      value: {
        id: 1,
        username: row.username,
        password_hash: row.password_hash,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
    };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function createSingleAdminUser(
  db: D1Database,
  username: string,
  passwordHash: string,
): Promise<Result<AdminUserRecord>> {
  try {
    const now = Date.now();
    const res = await db
      .prepare(
        `INSERT OR IGNORE INTO admin_users (id, username, password_hash, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?)`,
      )
      .bind(username, passwordHash, now, now)
      .run();

    if ((res.meta.changes ?? 0) === 0) {
      return fail("admin_already_initialized", 409);
    }

    return {
      ok: true,
      value: {
        id: 1,
        username,
        password_hash: passwordHash,
        created_at: now,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function updateSingleAdminCredentials(
  db: D1Database,
  username: string,
  passwordHash: string,
): Promise<Result<AdminUserRecord | null>> {
  try {
    const now = Date.now();
    const existing = await getAdminUser(db);
    if (!existing.ok) {
      return existing;
    }
    if (existing.value === null) {
      return { ok: true, value: null };
    }

    await db
      .prepare("UPDATE admin_users SET username = ?, password_hash = ?, updated_at = ? WHERE id = 1")
      .bind(username, passwordHash, now)
      .run();

    return {
      ok: true,
      value: {
        id: 1,
        username,
        password_hash: passwordHash,
        created_at: existing.value.created_at,
        updated_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function createAdminSession(
  db: D1Database,
  input: {
    tokenHash: string;
    username: string;
    ipAddress?: string;
    userAgent?: string;
    ttlSeconds: number;
  },
): Promise<Result<AdminSessionRecord>> {
  try {
    const now = Date.now();
    const id = `ses_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const expiresAt = now + input.ttlSeconds * 1000;
    const ua = input.userAgent ? input.userAgent.slice(0, 200) : null;

    await db.batch([
      db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(now),
      db
        .prepare(
          `INSERT INTO admin_sessions (id, token_hash, username, ip_address, user_agent, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(id, input.tokenHash, input.username, input.ipAddress ?? null, ua, expiresAt, now),
    ]);

    return {
      ok: true,
      value: {
        id,
        token_hash: input.tokenHash,
        username: input.username,
        ip_address: input.ipAddress,
        user_agent: ua ?? undefined,
        expires_at: expiresAt,
        created_at: now,
      },
    };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function getAdminSessionByHash(
  db: D1Database,
  tokenHash: string,
): Promise<Result<AdminSessionRecord | null>> {
  try {
    const now = Date.now();
    const row = await db
      .prepare("SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ?")
      .bind(tokenHash, now)
      .first<AdminSessionRow>();
    return { ok: true, value: row ? mapAdminSessionRow(row) : null };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function listAdminSessions(
  db: D1Database,
  currentSessionId?: string,
): Promise<Result<PublicAdminSessionRecord[]>> {
  try {
    const now = Date.now();
    const res = await db
      .prepare("SELECT * FROM admin_sessions WHERE expires_at > ? ORDER BY created_at DESC LIMIT 50")
      .bind(now)
      .all<AdminSessionRow>();

    return {
      ok: true,
      value: res.results.map((r) => ({
        id: r.id,
        username: r.username,
        ip_address: r.ip_address ?? undefined,
        user_agent: r.user_agent ?? undefined,
        expires_at: r.expires_at,
        created_at: r.created_at,
        is_current: currentSessionId !== undefined && r.id === currentSessionId,
      })),
    };
  } catch {
    return fail("db_read_failed", 500);
  }
}

export async function deleteAdminSessionByHash(db: D1Database, tokenHash: string): Promise<void> {
  try {
    await db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(tokenHash).run();
  } catch {
    // Best-effort logout
  }
}

export async function deleteAdminSessionById(db: D1Database, id: string): Promise<Result<boolean>> {
  try {
    const res = await db.prepare("DELETE FROM admin_sessions WHERE id = ?").bind(id).run();
    return { ok: true, value: (res.meta.changes ?? 0) > 0 };
  } catch {
    return fail("db_write_failed", 500);
  }
}

export async function deleteAllAdminSessions(
  db: D1Database,
  exceptSessionId?: string,
): Promise<Result<number>> {
  try {
    const res = exceptSessionId
      ? await db.prepare("DELETE FROM admin_sessions WHERE id != ?").bind(exceptSessionId).run()
      : await db.prepare("DELETE FROM admin_sessions").run();
    return { ok: true, value: res.meta.changes ?? 0 };
  } catch {
    return fail("db_write_failed", 500);
  }
}
