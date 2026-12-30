export type NotifyLevel = "debug" | "info" | "success" | "warning" | "error" | "critical";

export type ProviderType = "telegram" | "webhook";

export type AuthMethod = "bearer" | "hmac" | "url_key" | "admin_test" | "do_alarm";

export type DeliveryOutcome = "sent" | "filtered" | "deduplicated" | "retrying" | "failed";

export type MetadataValue = string | number | boolean;

export interface AppEnv {
  BOT_TOKEN: string;
  MASTER_SECRET: string;
  MASTER_TOKEN: string;
  VERSION?: string;
  DB: D1Database;
  NOTIFY_STATE: DurableObjectNamespace;
}

export interface NotifyLink {
  text: string;
  url: string;
}

export interface NotifyInput {
  target?: string;
  project?: string;
  level?: NotifyLevel;
  title?: string;
  message?: string;
  tags: string[];
  metadata: Record<string, MetadataValue>;
  silent?: boolean;
  dedupKey?: string;
  dedupTtl?: number;
  link?: NotifyLink;
  template?: string;
  vars?: Record<string, MetadataValue>;
}

export interface NormalizedNotifyPayload {
  project?: string;
  level: NotifyLevel;
  title: string;
  message: string;
  tags: string[];
  metadata: Record<string, MetadataValue>;
  link?: NotifyLink;
}

export interface TelegramTargetConfig {
  chat_id: string;
  thread_id?: number;
}

export interface WebhookTargetConfig {
  url: string;
  method?: "POST" | "PUT";
  headers?: Record<string, string>;
  secret?: string;
}

export type TargetConfig = TelegramTargetConfig | WebhookTargetConfig;

export interface TargetRecord {
  id: string;
  slug: string;
  name: string;
  provider: ProviderType;
  config: TargetConfig;
  allowed_levels: NotifyLevel[];
  silent_levels: NotifyLevel[];
  default_dedup_ttl: number;
  is_default: boolean;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface TargetInput {
  slug: string;
  name: string;
  provider: ProviderType;
  config: TargetConfig;
  allowed_levels?: NotifyLevel[];
  silent_levels?: NotifyLevel[];
  default_dedup_ttl?: number;
  is_default?: boolean;
  enabled?: boolean;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  default_project?: string;
  default_target?: string;
  allowed_targets: string[];
  ip_allowlist: string[];
  allow_url_push: boolean;
  rate_limit_override?: number;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface PublicApiKeyRecord {
  id: string;
  name: string;
  key_prefix: string;
  default_project?: string;
  default_target?: string;
  allowed_targets: string[];
  ip_allowlist: string[];
  allow_url_push: boolean;
  rate_limit_override?: number;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface ApiKeyCreateInput {
  name: string;
  default_project?: string;
  default_target?: string;
  allowed_targets?: string[];
  ip_allowlist?: string[];
  allow_url_push?: boolean;
  rate_limit_override?: number;
  enabled?: boolean;
}

export interface ApiKeyUpdateInput {
  name?: string;
  default_project?: string | null;
  default_target?: string | null;
  allowed_targets?: string[];
  ip_allowlist?: string[];
  allow_url_push?: boolean;
  rate_limit_override?: number | null;
  enabled?: boolean;
}

export interface RoutingRuleRecord {
  id: string;
  name: string;
  priority: number;
  match_project?: string;
  match_levels: NotifyLevel[];
  match_tags: string[];
  target_slugs: string[];
  force_silent?: boolean;
  stop_on_match: boolean;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export interface RoutingRuleInput {
  name: string;
  priority?: number;
  match_project?: string | null;
  match_levels?: NotifyLevel[];
  match_tags?: string[];
  target_slugs: string[];
  force_silent?: boolean | null;
  stop_on_match?: boolean;
  enabled?: boolean;
}

export interface TemplateRecord {
  id: string;
  slug: string;
  name: string;
  default_level: NotifyLevel;
  title_template: string;
  message_template: string;
  created_at: number;
  updated_at: number;
}

export interface TemplateInput {
  slug: string;
  name: string;
  default_level?: NotifyLevel;
  title_template: string;
  message_template: string;
}

export interface DiscoveredProjectRecord {
  project: string;
  first_seen_at: number;
  last_seen_at: number;
  total_count: number;
  last_level: NotifyLevel;
  last_target?: string;
}

export interface RateLimitSettings {
  limit: number;
  window_seconds: number;
}

export interface QuietHoursSettings {
  enabled: boolean;
  start: string;
  end: string;
  timezone_offset_minutes: number;
  bypass_levels: NotifyLevel[];
}

export interface RetryPolicySettings {
  enabled: boolean;
  delays_seconds: number[];
}

export interface DedupPolicySettings {
  emit_summary: boolean;
}

export interface SystemSettings {
  rate_limit: RateLimitSettings;
  quiet_hours: QuietHoursSettings;
  retry_policy: RetryPolicySettings;
  dedup_policy: DedupPolicySettings;
}

export interface SystemSettingsPatch {
  rate_limit?: RateLimitSettings;
  quiet_hours?: QuietHoursSettings;
  retry_policy?: RetryPolicySettings;
  dedup_policy?: DedupPolicySettings;
}

export interface AuthContext {
  method: "bearer" | "hmac" | "url_key";
  principal: string;
  keyId?: string;
  defaultProject?: string;
  defaultTarget?: string;
  allowedTargets?: string[];
  rateLimitOverride?: number;
  ipAddress?: string;
}

export interface DeliveryRecord {
  id: number;
  request_id: string;
  project?: string;
  target_slug: string;
  provider: ProviderType;
  level: NotifyLevel;
  auth_method: AuthMethod;
  key_id?: string;
  outcome: DeliveryOutcome;
  status_code: number;
  external_message_id?: string;
  fallback_plain: boolean;
  retry_count: number;
  error_code?: string;
  duration_ms: number;
  created_at: number;
}

export interface DeliveryWriteInput {
  request_id: string;
  project?: string;
  target_slug: string;
  provider: ProviderType;
  level: NotifyLevel;
  auth_method: AuthMethod;
  key_id?: string;
  outcome: DeliveryOutcome;
  status_code: number;
  external_message_id?: string;
  fallback_plain?: boolean;
  retry_count?: number;
  error_code?: string;
  duration_ms: number;
  created_at?: number;
}

export interface DeliveryQuery {
  project?: string;
  target?: string;
  level?: NotifyLevel;
  outcome?: DeliveryOutcome;
  keyId?: string;
  limit: number;
  offset: number;
}

export interface DeliveryTargetOutcome {
  target: string;
  provider: ProviderType;
  outcome: DeliveryOutcome;
  message_id?: string | number;
  fallback_plain?: boolean;
  error?: string;
}

export interface OverviewStats {
  version: string;
  api_version: string;
  schema_version: number;
  counts: {
    targets: number;
    enabled_targets: number;
    keys: number;
    rules: number;
    templates: number;
    projects: number;
  };
  deliveries_24h: {
    total: number;
    sent: number;
    filtered: number;
    deduplicated: number;
    retrying: number;
    failed: number;
    avg_duration_ms: number;
  };
  deliveries_7d_trend: Array<{
    day: string;
    sent: number;
    failed: number;
    suppressed: number;
  }>;
  bindings: {
    db: boolean;
    durable_object: boolean;
    bot_token_configured: boolean;
  };
}

export interface ErrorResponse {
  ok: false;
  error: string;
  code: number;
}

export interface HealthResponse {
  status: "ok";
  version: string;
  api_version: string;
  schema_version: number;
}

export interface ChannelUpsertCommand {
  action: "upsert";
  channel: string;
  chat_id: string;
  name: string;
  allowed_levels?: NotifyLevel[];
  silent_levels?: NotifyLevel[];
  default_dedup_ttl?: number;
  thread_id?: number;
  is_default?: boolean;
}

export interface ChannelDeleteCommand {
  action: "delete";
  channel: string;
}

export type LegacyChannelCommand = ChannelUpsertCommand | ChannelDeleteCommand;

export interface AdminUserRecord {
  id: 1;
  username: string;
  password_hash: string;
  created_at: number;
  updated_at: number;
}

export interface AdminSessionRecord {
  id: string;
  token_hash: string;
  username: string;
  ip_address?: string;
  user_agent?: string;
  expires_at: number;
  created_at: number;
}

export interface PublicAdminSessionRecord {
  id: string;
  username: string;
  ip_address?: string;
  user_agent?: string;
  expires_at: number;
  created_at: number;
  is_current?: boolean;
}

export interface RequestLogContext {
  requestId: string;
  path: string;
  status: number;
  durationMs: number;
  target?: string;
  project?: string;
  level?: NotifyLevel;
  authMethod?: AuthMethod | "admin";
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; code: number };
