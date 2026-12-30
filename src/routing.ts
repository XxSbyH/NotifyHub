import {
  getDefaultTarget,
  getTargetBySlug,
  listEnabledRoutingRules,
  listTargets,
} from "./store";
import type {
  AuthContext,
  NormalizedNotifyPayload,
  NotifyLevel,
  QuietHoursSettings,
  Result,
  RoutingRuleRecord,
  TargetRecord,
} from "./types";

export interface ResolvedRouteTarget {
  target: TargetRecord;
  filtered: boolean;
  silent: boolean;
}

function fail<T>(error: string, code = 403): Result<T> {
  return { ok: false, error, code };
}

export function isTargetAllowed(auth: AuthContext, targetSlug: string): boolean {
  if (auth.method === "hmac") {
    return true;
  }
  const allowed = auth.allowedTargets ?? [];
  return allowed.includes("*") || allowed.includes(targetSlug);
}

export function matchProjectPattern(pattern: string | undefined, project: string | undefined): boolean {
  if (!pattern || pattern === "*") {
    return true;
  }
  if (!project) {
    return false;
  }
  if (pattern.endsWith("*")) {
    return project.startsWith(pattern.slice(0, -1));
  }
  return project === pattern;
}

export function matchesRoutingRule(
  rule: RoutingRuleRecord,
  payload: NormalizedNotifyPayload,
): boolean {
  if (!rule.enabled) {
    return false;
  }
  if (!matchProjectPattern(rule.match_project, payload.project)) {
    return false;
  }
  if (rule.match_levels.length > 0 && !rule.match_levels.includes(payload.level)) {
    return false;
  }
  if (rule.match_tags.length > 0) {
    for (const requiredTag of rule.match_tags) {
      if (!payload.tags.includes(requiredTag)) {
        return false;
      }
    }
  }
  return true;
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  return Number(hStr) * 60 + Number(mStr);
}

export function isWithinQuietHours(
  quietHours: QuietHoursSettings,
  level: NotifyLevel,
  now: Date = new Date(),
): boolean {
  if (!quietHours.enabled) {
    return false;
  }
  if (quietHours.bypass_levels.includes(level)) {
    return false;
  }

  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const localMinutes = (((utcMinutes + quietHours.timezone_offset_minutes) % 1440) + 1440) % 1440;
  const start = parseMinutes(quietHours.start);
  const end = parseMinutes(quietHours.end);

  if (start === end) {
    return true;
  }
  if (start < end) {
    return localMinutes >= start && localMinutes < end;
  }
  return localMinutes >= start || localMinutes < end;
}

function resolveSilence(
  explicitSilent: boolean | undefined,
  ruleForceSilent: boolean | undefined,
  target: TargetRecord,
  level: NotifyLevel,
  quietHours: QuietHoursSettings,
  now: Date,
): boolean {
  if (explicitSilent !== undefined) {
    return explicitSilent;
  }
  if (ruleForceSilent !== undefined) {
    return ruleForceSilent;
  }
  if (target.silent_levels.includes(level)) {
    return true;
  }
  return isWithinQuietHours(quietHours, level, now);
}

export async function resolveDeliveryRoutes(
  db: D1Database,
  payload: NormalizedNotifyPayload,
  auth: AuthContext,
  options: {
    explicitTarget?: string;
    explicitSilent?: boolean;
    quietHours: QuietHoursSettings;
    now?: Date;
  },
): Promise<Result<ResolvedRouteTarget[]>> {
  const now = options.now ?? new Date();

  // 1. Explicit target/channel specified by caller
  if (options.explicitTarget !== undefined) {
    const targetRes = await getTargetBySlug(db, options.explicitTarget);
    if (!targetRes.ok) {
      return targetRes;
    }
    const target = targetRes.value;
    if (target === null || !target.enabled) {
      return fail("target_not_found", 403);
    }
    if (!isTargetAllowed(auth, target.slug)) {
      return fail("forbidden_target", 403);
    }
    return {
      ok: true,
      value: [
        {
          target,
          filtered: !target.allowed_levels.includes(payload.level),
          silent: resolveSilence(
            options.explicitSilent,
            undefined,
            target,
            payload.level,
            options.quietHours,
            now,
          ),
        },
      ],
    };
  }

  // 2. Auto routing via enabled routing rules (supports fan-out)
  const rulesRes = await listEnabledRoutingRules(db);
  if (!rulesRes.ok) {
    return rulesRes;
  }

  const matchedTargetsMap = new Map<string, { forceSilent?: boolean }>();
  for (const rule of rulesRes.value) {
    if (!matchesRoutingRule(rule, payload)) {
      continue;
    }
    for (const slug of rule.target_slugs) {
      if (!matchedTargetsMap.has(slug)) {
        matchedTargetsMap.set(slug, { forceSilent: rule.force_silent });
      }
    }
    if (rule.stop_on_match) {
      break;
    }
  }

  if (matchedTargetsMap.size > 0) {
    const allTargetsRes = await listTargets(db);
    if (!allTargetsRes.ok) {
      return allTargetsRes;
    }
    const targetBySlug = new Map(allTargetsRes.value.map((t) => [t.slug, t]));

    const resolved: ResolvedRouteTarget[] = [];
    let hadForbidden = false;

    for (const [slug, meta] of matchedTargetsMap.entries()) {
      const target = targetBySlug.get(slug);
      if (!target || !target.enabled) {
        continue;
      }
      if (!isTargetAllowed(auth, target.slug)) {
        hadForbidden = true;
        continue;
      }
      resolved.push({
        target,
        filtered: !target.allowed_levels.includes(payload.level),
        silent: resolveSilence(
          options.explicitSilent,
          meta.forceSilent,
          target,
          payload.level,
          options.quietHours,
          now,
        ),
      });
    }

    if (resolved.length > 0) {
      return { ok: true, value: resolved };
    }
    if (hadForbidden) {
      return fail("forbidden_target", 403);
    }
    return fail("target_not_found", 403);
  }

  // 3. Fallback to key default_target
  if (auth.defaultTarget) {
    const targetRes = await getTargetBySlug(db, auth.defaultTarget);
    if (!targetRes.ok) {
      return targetRes;
    }
    const target = targetRes.value;
    if (target === null || !target.enabled) {
      return fail("target_not_found", 403);
    }
    if (!isTargetAllowed(auth, target.slug)) {
      return fail("forbidden_target", 403);
    }
    return {
      ok: true,
      value: [
        {
          target,
          filtered: !target.allowed_levels.includes(payload.level),
          silent: resolveSilence(
            options.explicitSilent,
            undefined,
            target,
            payload.level,
            options.quietHours,
            now,
          ),
        },
      ],
    };
  }

  // 4. Fallback to global default target (zero-binding direct push!)
  const defaultRes = await getDefaultTarget(db);
  if (!defaultRes.ok) {
    return defaultRes;
  }
  const defaultTarget = defaultRes.value;
  if (defaultTarget === null) {
    return fail("no_default_target", 400);
  }
  if (!isTargetAllowed(auth, defaultTarget.slug)) {
    return fail("forbidden_target", 403);
  }

  return {
    ok: true,
    value: [
      {
        target: defaultTarget,
        filtered: !defaultTarget.allowed_levels.includes(payload.level),
        silent: resolveSilence(
          options.explicitSilent,
          undefined,
          defaultTarget,
          payload.level,
          options.quietHours,
          now,
        ),
      },
    ],
  };
}
