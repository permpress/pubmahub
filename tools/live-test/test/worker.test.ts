// The whole round trip against a pretend hub. `fetch` is replaced, so nothing leaves the machine.
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Env, Storage } from "../src/platform.ts";
import worker, { Ledger } from "../src/worker.ts";

const ORIGIN = "https://live-test.example.workers.dev";
const HUB = "https://hub.example.com/";
const TOKEN = "test-token";

function deployment() {
  const saved = new Map<string, unknown>();
  const storage: Storage = {
    get: async <T>(key: string) => structuredClone(saved.get(key)) as T | undefined,
    put: async (key, value) => void saved.set(key, structuredClone(value)),
  };
  let ledger: Ledger;
  const env: Env = { HUB, CONTROL_TOKEN: TOKEN, LEDGER: { idFromName: (name) => name, get: () => ({ fetch: (request) => ledger.fetch(request) }) } };
  ledger = new Ledger({ storage }, env);
  const call = (path: string, init?: RequestInit) => worker.fetch(new Request(ORIGIN + path, init), env);
  const control = (path: string, method = "POST", token = TOKEN) => call(`/control/${path}`, { method, headers: { authorization: `Bearer ${token}` } });
  return { call, control, saved };
}

/** Answers name lookups with a public address, and accepts whatever is posted to the hub. */
function pretendHub() {
  const posted: URLSearchParams[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === "cloudflare-dns.com") {
      return Response.json({ Status: 0, Answer: url.searchParams.get("type") === "A" ? [{ type: 1, data: "93.184.216.34" }] : [] });
    }
    posted.push(new URLSearchParams(String(init?.body)));
    return new Response(null, { status: 202 });
  });
  return posted;
}

async function signature(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return `sha1=${Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

afterEach(() => void vi.restoreAllMocks());

describe("the live test Worker", () => {
  test("subscribes, is verified, takes a signed delivery, and unsubscribes", async () => {
    const posted = pretendHub();
    const { call, control, saved } = deployment();
    expect(await (await control("subscribe")).json()).toEqual({ next: "await", status: 202 });
    const asked = posted[0]!;
    expect(asked.get("hub.topic")).toBe(`${ORIGIN}/feed`);

    const callback = new URL(asked.get("hub.callback")!).pathname;
    const check = (mode: string) => call(`${callback}?hub.mode=${mode}&hub.topic=${encodeURIComponent(`${ORIGIN}/feed`)}&hub.challenge=abc&hub.lease_seconds=3600`);
    expect(await (await check("subscribe")).text()).toBe("abc");

    await control("publish");
    const feed = await (await call("/feed")).text();
    const delivery = await call(callback, { method: "POST", headers: { "x-hub-signature": await signature(asked.get("hub.secret")!, feed) }, body: feed });
    expect(delivery.status).toBe(204);

    await control("unsubscribe");
    expect(await (await check("unsubscribe")).text()).toBe("abc");
    const status = await (await control("status", "GET")).text();
    const { subscription, log } = JSON.parse(status);
    expect(subscription.ended).toBe("unsubscribed");
    expect(log.find((entry: { what: string }) => entry.what === "post")).toMatchObject({ kind: "delivery", signatureMethod: "sha1", items: ["urn:pubmahub:live-test:1", "urn:pubmahub:live-test:0"] });
    expect(status).not.toContain(asked.get("hub.secret"));
    expect(status).not.toContain((saved.get("subscription") as { callbackId: string }).callbackId);
  });

  test.each(["", "wrong"])("hides its controls from the token %j", async (token) => {
    const { control } = deployment();
    expect((await control("status", "GET", token)).status).toBe(404);
  });

  test("records nothing a stranger sends to a callback", async () => {
    const { call, saved } = deployment();
    expect((await call("/websub/nonsense?hub.mode=subscribe&hub.topic=x&hub.challenge=c")).status).toBe(404);
    expect((await call("/websub/nonsense", { method: "POST", body: "x", headers: { "x-hub-signature": "a".repeat(60_000) } })).status).toBe(410);
    expect(saved.size).toBe(0);
  });
});
