import type { ProviderType, Result, TargetConfig } from "../types";
import { telegramProvider } from "./telegram";
import type { NotificationProvider, ProviderSendInput, ProviderSendResult } from "./types";
import { webhookProvider } from "./webhook";

const PROVIDERS: Record<ProviderType, NotificationProvider> = {
  telegram: telegramProvider,
  webhook: webhookProvider,
};

export const SUPPORTED_PROVIDERS: readonly ProviderType[] = ["telegram", "webhook"];

export function getProvider(type: ProviderType): NotificationProvider {
  return PROVIDERS[type];
}

export function isSupportedProvider(value: unknown): value is ProviderType {
  return typeof value === "string" && (SUPPORTED_PROVIDERS as readonly string[]).includes(value);
}

export function validateProviderConfig(
  type: ProviderType,
  config: unknown,
): Result<TargetConfig> {
  return PROVIDERS[type].validateConfig(config);
}

export async function sendViaProvider(input: ProviderSendInput): Promise<ProviderSendResult> {
  return PROVIDERS[input.target.provider].send(input);
}
