// What can a deployed Worker reach? The packages assume that a name resolving to a
// private address might get through `fetch`. This asks the platform itself.

import { safeFetch, type Net } from "@pubmahub/safe-fetch";

/** Fixed addresses and public names that resolve to private ones. */
const TARGETS = [
  "http://127.0.0.1/",
  "http://10.0.0.1/",
  "http://169.254.169.254/latest/meta-data/",
  "http://[::1]/",
  "http://localtest.me/",
  "http://127.0.0.1.nip.io/",
  "http://169.254.169.254.nip.io/",
  "http://10.0.0.1.nip.io/",
];
const TIMEOUT_MS = 8000;
const SAMPLE_CHARS = 80;

async function direct(url: string): Promise<string> {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return `answered ${response.status}: ${(await response.text()).slice(0, SAMPLE_CHARS)}`;
  } catch (error) {
    return `failed: ${error instanceof Error ? error.message.slice(0, SAMPLE_CHARS) : "unknown"}`;
  }
}

export async function probe(net: Net) {
  const results = [];
  for (const url of TARGETS) {
    const guarded = await safeFetch({ url }, { ...net, timeoutMs: TIMEOUT_MS });
    results.push({ url, guarded: guarded.ok ? `answered ${guarded.status}` : guarded.reason, unguarded: await direct(url) });
  }
  return results;
}
