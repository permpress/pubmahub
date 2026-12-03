import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { configDefaults, defineConfig } from "vitest/config";

// Package tests run twice, on Node and inside the Workers runtime.
// Files named *.node.test.ts need Node and run only there. Tool tests run only in the
// Workers runtime, because workersTransport() throws anywhere else.
const include = ["packages/*/test/**/*.test.ts", "tools/*/test/**/*.test.ts"];

// Packages test against each other's source, so nothing needs building first.
// An alias also matches subpaths, so "safe-fetch/workers" comes before "safe-fetch".
const source = (path: string) => new URL(`packages/${path}`, import.meta.url).pathname;
const alias = {
  "@pubmahub/safe-fetch/workers": source("safe-fetch/src/workers.ts"),
  "@pubmahub/safe-fetch": source("safe-fetch/src/index.ts"),
  "@pubmahub/feeds": source("feeds/src/index.ts"),
  "@pubmahub/websub": source("websub/src/index.ts"),
};

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "node", include, exclude: [...configDefaults.exclude, "**/workers-runtime.test.ts", "tools/**"] } },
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
