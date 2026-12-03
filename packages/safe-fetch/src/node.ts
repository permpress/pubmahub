import { createNodeTransport, systemDependencies } from "./node-transport.ts";
import type { Transport } from "./transport.ts";

/** Resolves each host, refuses non-public addresses, and connects only to what it checked. */
export function nodeTransport(): Transport {
  return createNodeTransport(systemDependencies);
}
