export type NotifyLevel = "info" | "warning" | "error" | "success";

export type MetadataValue = string | number | boolean;

export interface AppEnv {
  BOT_TOKEN: string;
  MASTER_SECRET: string;
  MASTER_TOKEN?: string;
  VERSION?: string;
  NOTIFY_KV: KVNamespace;
}

export interface NotifyPayload {
  channel: string;
  level: NotifyLevel;
  title: string;
  message: string;
  metadata: Record<string, MetadataValue>;
}

export interface ChannelConfig {
  chat_id: string;
  name: string;
  allowed_levels: NotifyLevel[];
  token_ids: string[];
}

export interface BearerTokenRecord {
  token_id: string;
  token_hash: string;
  channels: string[];
  ip_allowlist?: string[];
}

export interface AuthContext {
  method: "bearer" | "hmac";
  principal: string;
  tokenId?: string;
  channels?: string[];
  ipAddress?: string;
}

export interface RateLimitConfig {
  limit: number;
  window_seconds: number;
}

export interface ErrorResponse {
  ok: false;
  error: string;
  code: number;
}

export interface NotifySuccessResponse {
  ok: true;
  message_id?: number;
  filtered?: boolean;
}

export interface HealthResponse {
  status: "ok";
  version: string;
}

export interface ChannelUpsertRequest {
  action: "upsert";
  channel: string;
  chat_id: string;
  name: string;
  allowed_levels?: NotifyLevel[];
  token_ids?: string[];
}

export interface ChannelDeleteRequest {
  action: "delete";
  channel: string;
}

export type ChannelCommand = ChannelUpsertRequest | ChannelDeleteRequest;

export interface ChannelCommandResult {
  action: "upsert" | "delete";
  channel: string;
}

export interface ChannelResolution {
  chatId: string;
  config: ChannelConfig;
  filtered: boolean;
}

export interface TelegramResult {
  messageId: number;
}

export interface RequestLogContext {
  requestId: string;
  path: string;
  status: number;
  durationMs: number;
  channel?: string;
  level?: NotifyLevel;
  authMethod?: "bearer" | "hmac" | "admin";
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; code: number };
