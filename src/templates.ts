import type { MetadataValue } from "./types";

const PLACEHOLDER_PATTERN = /\{\{\s*([A-Za-z0-9_.-]+)\s*(?:\|([^}]*))?\s*\}\}/g;

export function renderTemplateString(
  template: string,
  vars: Record<string, MetadataValue>,
): string {
  return template.replace(PLACEHOLDER_PATTERN, (_match, rawKey: string, fallback?: string) => {
    const value = vars[rawKey];
    if (value !== undefined) {
      return String(value);
    }
    if (fallback !== undefined) {
      return fallback.trim();
    }
    return `{{${rawKey}}}`;
  });
}
