import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./src/index.ts",
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          ORIGIN_SUBSCRIPTION_URL: "https://upstream.test/subscription",
          SUBSCRIPTION_TOKEN: "test-token-not-a-real-secret",
        },
      },
    }),
  ],
});
