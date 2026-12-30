-- NotifyHub v1.0.0 D1 Schema

CREATE TABLE IF NOT EXISTS targets (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  config_json TEXT NOT NULL,
  allowed_levels_json TEXT NOT NULL,
  silent_levels_json TEXT NOT NULL,
  default_dedup_ttl INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  default_project TEXT,
  default_target TEXT,
  allowed_targets_json TEXT NOT NULL,
  ip_allowlist_json TEXT NOT NULL,
  allow_url_push INTEGER NOT NULL DEFAULT 0,
  rate_limit_override INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS routing_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  match_project TEXT,
  match_levels_json TEXT NOT NULL,
  match_tags_json TEXT NOT NULL,
  target_slugs_json TEXT NOT NULL,
  force_silent INTEGER,
  stop_on_match INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_routing_rules_priority
  ON routing_rules(enabled, priority ASC);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  default_level TEXT NOT NULL DEFAULT 'info',
  title_template TEXT NOT NULL,
  message_template TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS discovered_projects (
  project TEXT PRIMARY KEY,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  total_count INTEGER NOT NULL DEFAULT 1,
  last_level TEXT NOT NULL,
  last_target TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  project TEXT,
  target_slug TEXT NOT NULL,
  provider TEXT NOT NULL,
  level TEXT NOT NULL,
  auth_method TEXT NOT NULL,
  key_id TEXT,
  outcome TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  external_message_id TEXT,
  fallback_plain INTEGER NOT NULL DEFAULT 0,
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  duration_ms INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deliveries_created_at
  ON deliveries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_project_created
  ON deliveries(project, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_target_created
  ON deliveries(target_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_outcome_created
  ON deliveries(outcome, created_at DESC);

INSERT OR IGNORE INTO settings (key, value_json, updated_at) VALUES
  ('rate_limit', '{"limit":60,"window_seconds":60}', 0),
  ('quiet_hours', '{"enabled":false,"start":"23:00","end":"08:00","timezone_offset_minutes":480,"bypass_levels":["error","critical"]}', 0),
  ('retry_policy', '{"enabled":true,"delays_seconds":[10,30,120]}', 0),
  ('dedup_policy', '{"emit_summary":true}', 0);
