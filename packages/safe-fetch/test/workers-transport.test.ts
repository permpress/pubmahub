import { describe, expect, test } from "vitest";
import { safeFetch, type Net } from "../src/index.ts";
import { createWorkersTransport } from "../src/workers-transport.ts";
import { workersTransport } from "../src/workers.ts";

type Records = { A?: string[]; AAAA?: string[]; Status?: number };

function fake(records: Records, reply: () => Response = () => new Response("ok")) {
  const requested: string[] = [];
  const net: Net = {
    maxBytes: 100,
    timeoutMs: 2000,
    maxRedirects: 3,
    userAgent: "test-agent",
    transport: createWorkersTransport(async (url, init) => {
      const parsed = new URL(url);
      if (parsed.hostname === "cloudflare-dns.com") {
        const type = parsed.searchParams.get("type") as "A" | "AAAA";
        const answers = (records[type] ?? []).map((data) => ({ type: type === "A" ? 1 : 28, data }));
        // An alias in the answer is not an address.
        return Response.json({ Status: records.Status ?? 0, Answer: [{ type: 5, data: "alias.example.net." }, ...answers] });
      }
      requested.push(url);
      expect(init.redirect).toBe("manual");
      return reply();
    }),
  };
  return { net, requested };
}

const url = "https://feeds.example.com/";

describe("the Workers transport", () => {
  test("fetches a host with public addresses", async () => {
    const { net, requested } = fake({ A: ["93.184.216.34"], AAAA: ["2606:4700:4700::1111"] });
    const result = await safeFetch({ url }, net);
    expect(result.ok && new TextDecoder().decode(result.bytes)).toBe("ok");
    expect(requested).toEqual([url]);
  });

  test.each<[Records]>([[{ A: ["10.0.0.1"] }], [{ A: ["93.184.216.34"], AAAA: ["::1"] }]])(
    "blocks a lookup answering %j",
    async (records) => {
      const { net, requested } = fake(records);
      expect(await safeFetch({ url }, net)).toMatchObject({ ok: false, reason: "blocked" });
      expect(requested).toEqual([]);
    },
  );

  test.each<[Records]>([[{}], [{ Status: 2, A: ["93.184.216.34"] }]])("does not fetch after a lookup of %j", async (records) => {
    const { net, requested } = fake(records);
    expect(await safeFetch({ url }, net)).toMatchObject({ ok: false, reason: "network" });
    expect(requested).toEqual([]);
  });

  test("skips the lookup for an address literal", async () => {
    const { net, requested } = fake({ Status: 2 });
    expect(await safeFetch({ url: "https://93.184.216.34/" }, net)).toMatchObject({ ok: true });
    expect(requested).toHaveLength(1);
  });

  test("hides headers that describe an encoding the runtime removed", async () => {
    const { net } = fake({ A: ["93.184.216.34"] }, () =>
      new Response("plain", { headers: { "content-encoding": "gzip", "content-length": "9999" } }),
    );
    const result = await safeFetch({ url }, net);
    expect(result.ok && [...result.headers.keys()]).not.toContain("content-length");
  });

  test("caps a streamed body", async () => {
    const { net } = fake({ A: ["93.184.216.34"] }, () => new Response("x".repeat(101)));
    expect(await safeFetch({ url }, net)).toMatchObject({ ok: false, reason: "too-large" });
  });

  test("can be created only in a Worker that has the required flag", ({ task }) => {
    if (task.file.projectName === "workers") expect(() => workersTransport()).not.toThrow();
    else expect(() => workersTransport()).toThrow("global_fetch_strictly_public");
  });
});
