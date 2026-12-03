import type { Net } from "@pubmahub/safe-fetch";
import { describe, expect, test } from "vitest";
import { discoverFeeds, discoverHubs } from "../src/index.ts";
import { parseLinkHeader } from "../src/link-header.ts";

const URL_ = "https://example.com/blog/";
const bytes = (text: string) => new TextEncoder().encode(text);
const hubs = (document: string, headers: Record<string, string> = {}) =>
  discoverHubs({ bytes: bytes(document), url: URL_, headers: new Headers(headers) });

const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><link rel="self" href="atom.xml"/><link rel="hub" href="https://doc-hub.example.com/"/></feed>';

describe("Link headers", () => {
  test("keeps commas and semicolons that belong to an address or a quoted value", () => {
    const header = '<https://a.example.com/x,y;z>; title="one, two; \\"three\\""; rel="hub self", </feed>;rel=self';
    expect(parseLinkHeader(header, URL_)).toEqual([
      { url: "https://a.example.com/x,y;z", rels: ["hub", "self"] },
      { url: "https://example.com/feed", rels: ["self"] },
    ]);
  });

  test("skips malformed entries and entries without a relation", () => {
    expect(parseLinkHeader("nonsense, <https://a.example.com/>, <https://b.example.com/>; rel=HUB", URL_)).toEqual([
      { url: "https://b.example.com/", rels: ["hub"] },
    ]);
  });

  test("reads spaces that lead nowhere quickly", () => {
    const started = Date.now();
    parseLinkHeader(`<https://h.example.com/>; rel=self,${" ".repeat(100_000)}x`, URL_);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("reads a long hostile header quickly", () => {
    const started = Date.now();
    for (const header of ["<,".repeat(100_000), "<".repeat(100_000), `<a>;${" ".repeat(100_000)}`, `<a>; t="${"\\\\".repeat(50_000)}`, ",".repeat(100_000)]) {
      parseLinkHeader(header, URL_);
    }
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("discovering hubs", () => {
  test("takes hubs and topic from a header over the document", () => {
    const link = '<https://hub.example.com/>; rel=hub, <https://example.com/topic>; rel=self';
    expect(hubs(atom, { link })).toEqual({ self: "https://example.com/topic", hubs: ["https://hub.example.com/"], source: "header" });
  });

  test("reads the feed when no header names a hub", () => {
    expect(hubs(atom)).toEqual({ self: "https://example.com/blog/atom.xml", hubs: ["https://doc-hub.example.com/"], source: "document" });
  });

  test("falls back to a header's topic when the document names a hub but no topic", () => {
    const rss = '<rss version="2.0" xmlns:a="http://www.w3.org/2005/Atom"><channel><a:link rel="hub" href="https://doc-hub.example.com/"/></channel></rss>';
    expect(hubs(rss, { link: "<https://example.com/topic>; rel=self" })).toMatchObject({ self: "https://example.com/topic", source: "document" });
  });

  test("reads the head of an HTML page", () => {
    const page = '<!doctype html><html><head><base href="/b/"><link rel="hub" href="https://hub.example.com/?a=1&amp;b=2"><link rel="self" href="me"></head><body><link rel="hub" href="https://body.example.com/"></body></html>';
    expect(hubs(page)).toEqual({ self: "https://example.com/b/me", hubs: ["https://hub.example.com/?a=1&b=2"], source: "document" });
  });

  test("reads a relation written as its registry address", () => {
    const link = "<https://hub.example.com/>; rel=\"http://www.iana.org/assignments/relation/hub\"";
    expect(hubs("", { link }).hubs).toEqual(["https://hub.example.com/"]);
  });

  test("reports none, and drops addresses that are not web addresses", () => {
    expect(hubs('<html><head><link rel="hub" href="javascript:x"></head></html>', { link: "<ftp://x/>; rel=hub" })).toEqual({ hubs: [], source: "none" });
  });

  test("finds a hub that follows more items than parsing would keep", () => {
    const rss = `<rss version="2.0" xmlns:a="http://www.w3.org/2005/Atom"><channel>${"<item><guid>g</guid></item>".repeat(600)}<a:link rel="hub" href="https://late.example.com/"/></channel></rss>`;
    expect(hubs(rss).hubs).toEqual(["https://late.example.com/"]);
  });

  test.each(["<br>".repeat(120), "<!DOCTYPE x>"])("keeps a feed's details when a later item cannot be read: %#", async (fault) => {
    const rss = `<rss version="2.0" xmlns:a="http://www.w3.org/2005/Atom"><channel><title>T</title><a:link rel="hub" href="https://hub.example.com/"/><item><description>${fault}`;
    expect(hubs(rss).hubs).toEqual(["https://hub.example.com/"]);
  });

  test("survives a huge base shared by thousands of links", () => {
    const page = `<head><base href="/${"a".repeat(1_000_000)}/">${'<link rel=hub href="https://h.example.com/">'.repeat(10_000)}`;
    expect(hubs(page).hubs).toEqual(["https://h.example.com/"]);
  });

  test("passes over what noscript and template hold, and keeps reading", () => {
    const page = '<head><noscript><img src=x><link rel=hub href="https://no.example.com/"></noscript><template><div></div></template><link rel=hub href="https://yes.example.com/">';
    expect(hubs(page).hubs).toEqual(["https://yes.example.com/"]);
  });

  test("reads a flood of end tags over a nested head quickly", () => {
    const started = Date.now();
    hubs(`<head>${"<template>".repeat(2000)}${"</x>".repeat(1_000_000)}`);
    expect(Date.now() - started).toBeLessThan(1500);
  });

  test("reads a deeply nested head quickly", () => {
    const started = Date.now();
    expect(hubs(`<head>${"<template>".repeat(200_000)}`).source).toBe("none");
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe("discovering feeds", () => {
  const net = (body: string, status = 200): Net => ({
    maxBytes: 100_000,
    timeoutMs: 2000,
    maxRedirects: 0,
    userAgent: "test-agent",
    transport: {
      send: async () => ({ status, headers: new Headers(), body: (async function* () { yield bytes(body); })(), close() {} }),
    },
  });

  test("lists the feeds a page links from its head", async () => {
    const page = `<html><head>
      <link rel="alternate" type="application/rss+xml; charset=utf-8" title="Posts &amp; more" href="/rss">
      <link rel="alternate" type="application/atom+xml" href="atom">
      <link rel="alternate" type="application/feed+json" href="/rss">
      <link rel="alternate" type="application/json" href="/api">
      <link rel="stylesheet" type="application/rss+xml" href="/not">
    </head></html>`;
    expect(await discoverFeeds(URL_, net(page))).toEqual({
      ok: true,
      feeds: [
        { url: "https://example.com/rss", family: "rss", title: "Posts & more" },
        { url: "https://example.com/blog/atom", family: "atom" },
      ],
    });
  });

  test("returns the address itself when it is a feed", async () => {
    const feed = '<rss version="2.0"><channel><title>T</title><item/></channel></rss>';
    expect(await discoverFeeds(URL_, net(feed))).toEqual({ ok: true, feeds: [{ url: URL_, family: "rss", title: "T" }] });
  });

  test("reports an empty list for a page without feeds", async () => {
    expect(await discoverFeeds(URL_, net("<p>hello</p>"))).toEqual({ ok: true, feeds: [] });
  });

  test("cuts a feed's own title short", async () => {
    const result = await discoverFeeds(URL_, net(`<rss version="2.0"><channel><title>${"t".repeat(5000)}</title></channel></rss>`));
    expect(result.ok && result.feeds[0]!.title).toHaveLength(512);
  });

  test("reports unreadable JSON as an error, not as a site without feeds", async () => {
    expect(await discoverFeeds(URL_, net('{"items": '))).toEqual({ ok: false, error: expect.stringContaining("not a feed") });
  });

  test.each([
    ["an error status", URL_, net("", 500), "answered 500"],
    ["a refused address", "http://127.0.0.1/", net(""), "blocked"],
  ])("reports %s as an error", async (_what, url, fake, message) => {
    expect(await discoverFeeds(url, fake)).toEqual({ ok: false, error: expect.stringContaining(message) });
  });
});
