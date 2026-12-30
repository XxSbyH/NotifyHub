import {
  applyD1Migrations,
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import worker from "../src/index";

export async function setupDatabase(): Promise<void> {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM admin_sessions"),
    env.DB.prepare("DELETE FROM admin_users"),
    env.DB.prepare("DELETE FROM deliveries"),
    env.DB.prepare("DELETE FROM discovered_projects"),
    env.DB.prepare("DELETE FROM routing_rules"),
    env.DB.prepare("DELETE FROM templates"),
    env.DB.prepare("DELETE FROM api_keys"),
    env.DB.prepare("DELETE FROM targets"),
    env.DB.prepare("DELETE FROM settings"),
    env.DB.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('rate_limit', '{\"limit\":60,\"window_seconds\":60}', 0)",
    ),
    env.DB.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('quiet_hours', '{\"enabled\":false,\"start\":\"23:00\",\"end\":\"08:00\",\"timezone_offset_minutes\":480,\"bypass_levels\":[\"error\",\"critical\"]}', 0)",
    ),
    env.DB.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('retry_policy', '{\"enabled\":true,\"delays_seconds\":[10,30,120]}', 0)",
    ),
    env.DB.prepare(
      "INSERT INTO settings (key, value_json, updated_at) VALUES ('dedup_policy', '{\"emit_summary\":true}', 0)",
    ),
  ]);
}

export function adminHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${env.MASTER_TOKEN}`,
    "Content-Type": "application/json",
  };
}

export async function dispatch(request: Request): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch!(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}
