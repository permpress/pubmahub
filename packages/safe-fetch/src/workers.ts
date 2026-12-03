import type { Transport } from "./transport.ts";
import { createWorkersTransport } from "./workers-transport.ts";

interface Runtime {
  Cloudflare?: { compatibilityFlags?: Record<string, boolean> };
}

/**
 * Sends through the Workers `fetch`. Requires the `global_fetch_strictly_public`
 * compatibility flag. See the README for what this cannot prevent.
 */
export function workersTransport(): Transport {
  const flags = (globalThis as Runtime).Cloudflare?.compatibilityFlags;
  if (flags?.["global_fetch_strictly_public"] !== true) {
    throw new Error("workersTransport() needs a Worker with the global_fetch_strictly_public compatibility flag");
  }
  const encodings = flags["brotli_content_encoding"] === true ? ["gzip", "br"] : ["gzip"];
  return createWorkersTransport((url, init) => fetch(url, init), encodings);
}
