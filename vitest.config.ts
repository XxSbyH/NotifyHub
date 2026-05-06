import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig({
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
          VERSION: "test",
        },
        kvNamespaces: ["NOTIFY_KV"],
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
  },
});
