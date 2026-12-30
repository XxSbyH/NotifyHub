import type {
  AppEnv,
  NormalizedNotifyPayload,
  ProviderType,
  Result,
  TargetConfig,
  TargetRecord,
} from "../types";

export interface ProviderSendInput {
  target: TargetRecord;
  payload: NormalizedNotifyPayload;
  silent: boolean;
  env: AppEnv;
}

export interface ProviderSendResult {
  ok: boolean;
  externalMessageId?: string;
  fallbackPlain?: boolean;
  retryable?: boolean;
  retryAfterSeconds?: number;
  errorCode?: string;
  statusCode: number;
}

export interface NotificationProvider {
  readonly type: ProviderType;
  validateConfig(config: unknown): Result<TargetConfig>;
  send(input: ProviderSendInput): Promise<ProviderSendResult>;
}
