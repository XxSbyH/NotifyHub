declare module "cloudflare:workers" {
  export type ProvidedEnv = import("../src/types").AppEnv & {
    TEST_MIGRATIONS: import("@cloudflare/vitest-pool-workers").D1Migration[];
  };
  export const env: ProvidedEnv;
}

declare module "cloudflare:test" {
  export function applyD1Migrations(
    db: D1Database,
    migrations: import("@cloudflare/vitest-pool-workers").D1Migration[],
    migrationsTableName?: string,
  ): Promise<void>;
  export function createExecutionContext(): ExecutionContext;
  export function waitOnExecutionContext(ctx: ExecutionContext): Promise<void>;
  export function runDurableObjectAlarm(stub: DurableObjectStub): Promise<boolean>;
}
