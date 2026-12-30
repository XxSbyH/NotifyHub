import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";
import { APP_VERSION } from "./src/version";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");

  return {
    plugins: [
      cloudflareTest({
        wrangler: {
          configPath: "./wrangler.toml",
        },
        miniflare: {
          bindings: {
            BOT_TOKEN: "test-bot-token",
            MASTER_SECRET: "test-master-secret",
            MASTER_TOKEN: "test-master-token",
            VERSION: APP_VERSION,
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
    test: {
      include: ["test/**/*.test.ts"],
    },
  };
});
