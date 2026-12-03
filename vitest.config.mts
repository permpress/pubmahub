import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { configDefaults, defineConfig } from "vitest/config";

// Package tests run twice, on Node and inside the Workers runtime.
// Files named *.node.test.ts need Node and run only there.
const include = ["packages/*/test/**/*.test.ts"];

// Packages test against each other's source, so nothing needs building first.
const alias = { "@pubmahub/safe-fetch": new URL("packages/safe-fetch/src/index.ts", import.meta.url).pathname };

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "node", include, exclude: [...configDefaults.exclude, "**/workers-runtime.test.ts"] } },
      {
        resolve: { alias },
        plugins: [
          cloudflareTest({
            miniflare: { compatibilityDate: "2026-11-01", compatibilityFlags: ["global_fetch_strictly_public"] },
          }),
        ],
        test: {
          name: "workers",
          include,
          exclude: [...configDefaults.exclude, "**/*.node.test.ts"],
          globalSetup: ["packages/safe-fetch/test/encoding-server.ts"],
        },
      },
    ],
  },
});
