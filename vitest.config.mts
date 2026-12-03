import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { configDefaults, defineConfig } from "vitest/config";

// Package tests run twice, on Node and inside the Workers runtime.
// Files named *.node.test.ts need Node and run only there.
const include = ["packages/*/test/**/*.test.ts"];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include, exclude: [...configDefaults.exclude, "**/workers-runtime.test.ts"] } },
      {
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
