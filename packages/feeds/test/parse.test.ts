import { describe, expect, test } from "vitest";
import { parseFeed, type ParseResult } from "../src/index.ts";

// Every document here is invented; each reproduces something real feeds do.
const URL_ = "https://example.com/blog/feed.xml";
const encode = (text: string) => new TextEncoder().encode(text);

async function parse(text: string, extra: { maxItems?: number; headers?: Headers } = {}) {
  const result = await parseFeed({ bytes: encode(text), url: URL_, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result;
}

const rss = (items: string, channel = "<title>T</title>") =>
  `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:media="http://search.yahoo.com/mrss/"><channel>${channel}${items}</channel></rss>`;

describe("RSS 2.0", () => {
  test("reads a podcast", async () => {
    const result = await parse(
      rss(
        `<item><title>One &amp; only</title><link>/one</link><guid isPermaLink="false">ep-1</guid>
          <pubDate>Tue, 03 Mar 2026 10:30:00 EST</pubDate><dc:creator>Ada</dc:creator>
          <description>&lt;p&gt;Short&lt;/p&gt;</description>
          <content:encoded><![CDATA[<p>Long <img src="a.png"></p>]]></content:encoded>
          <enclosure url="media/1.mp3" length="1234" type="audio/mpeg"/><itunes:duration>1:02:03</itunes:duration></item>`,
        `<title>Show</title><link>https://example.com/</link><description>About</description><language>en</language>
          <atom:link rel="self" href="${URL_}"/><atom:link rel="hub" href="https://hub.example.com/"/>
          <itunes:image href="/art.jpg"/>`,
      ),
    );
    expect(result.warnings).toEqual([]);
    expect(result.feed).toEqual({
      format: "rss2", title: "Show", description: "About", language: "en", siteUrl: "https://example.com/",
      iconUrl: "https://example.com/art.jpg", selfUrl: URL_, hubUrls: ["https://hub.example.com/"],
    });
    expect(result.items).toEqual([
      {
        id: "ep-1", idSource: "guid", fingerprints: [expect.stringMatching(/^v1:[0-9a-f]{64}$/)],
        url: "https://example.com/one", title: "One & only", authors: [{ name: "Ada" }],
        published: "2026-03-03T15:30:00.000Z",
        summary: { untrustedHtml: "<p>Short</p>" }, contentHtml: { untrustedHtml: '<p>Long <img src="a.png"></p>' },
        contentBaseUrl: "https://example.com/one",
        enclosures: [{ url: "https://example.com/blog/media/1.mp3", type: "audio/mpeg", length: 1234, durationSeconds: 3723 }],
      },
    ]);
  });

  test("puts markup written without escaping back together", async () => {
    const { items } = await parse(rss('<item><guid>g</guid><description><p class="a&amp;b">x &lt; y<br/></p></description></item>'));
    expect(items[0]!.summary).toEqual({ untrustedHtml: '<p class="a&amp;b">x &lt; y<br></p>' });
  });

  test("drops addresses that are not web addresses", async () => {
    const { feed, items } = await parse(
      rss('<item><guid>g</guid><link>javascript:alert(1)</link><enclosure url="file:///etc/passwd"/></item>', "<link>data:text/html,x</link>"),
    );
    expect(feed.siteUrl).toBeUndefined();
    expect(items[0]!.url).toBeUndefined();
    expect(items[0]!.enclosures).toEqual([]);
  });

  test("reads media attachments and email-style authors", async () => {
    const { items } = await parse(
      rss('<item><guid>g</guid><author>a@example.com (Ann)</author><media:group><media:content url="/v.mp4" type="video/mp4" duration="90"/></media:group></item>'),
    );
    expect(items[0]!.authors).toEqual([{ name: "Ann" }]);
    expect(items[0]!.enclosures).toEqual([{ url: "https://example.com/v.mp4", type: "video/mp4", durationSeconds: 90 }]);
  });

  test("reads 0.91", async () => {
    const { feed } = await parse('<!DOCTYPE rss PUBLIC "-//Netscape//DTD RSS 0.91//EN" "x.dtd"><rss version="0.91"><channel><title>Old</title></channel></rss>');
    expect(feed).toMatchObject({ format: "rss0.9", title: "Old" });
  });
});

describe("namespaces written with the other scheme", () => {
  test("still carry content, authors, and links", async () => {
    const { feed, items } = await parse(
      `<rss version="2.0" xmlns:content="https://purl.org/rss/1.0/modules/content/" xmlns:dc="https://purl.org/dc/elements/1.1/" xmlns:atom="https://www.w3.org/2005/Atom"><channel><atom:link rel="self" href="/self"/><item><guid>g</guid><dc:creator>Ada</dc:creator><content:encoded>body</content:encoded></item></channel></rss>`,
    );
    expect(feed.selfUrl).toBe("https://example.com/self");
    expect(items[0]).toMatchObject({ authors: [{ name: "Ada" }], contentHtml: { untrustedHtml: "body" } });
  });
});

describe("RSS 1.0", () => {
  test("reads items beside the channel, identified by rdf:about", async () => {
    const { feed, items } = await parse(
      `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel rdf:about="x"><title>R</title><link>https://example.com/</link></channel>
        <image><url>/logo.png</url></image>
        <item rdf:about="https://example.com/1"><title>First</title><link>https://example.com/1</link><dc:date>2026-01-02</dc:date></item></rdf:RDF>`,
    );
    expect(feed).toMatchObject({ format: "rss1", title: "R", iconUrl: "https://example.com/logo.png" });
    expect(items[0]).toMatchObject({ id: "https://example.com/1", idSource: "rdf-about", title: "First", published: "2026-01-02T00:00:00.000Z" });
  });
});

describe("Atom", () => {
  const atom = (body: string) => `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="fr">${body}</feed>`;

  test("reads text, HTML, and XHTML constructs, links, and inherited authors", async () => {
    const { feed, items } = await parse(
      atom(`<title type="html">A &lt;em&gt;fine&lt;/em&gt; &amp;amp; feed</title><author><name>Fay</name></author>
        <link href="/" rel="alternate" type="text/html"/><link rel="self" href="atom.xml"/><link rel="http://www.iana.org/assignments/relation/hub" href="https://hub.example.com/"/>
        <entry xml:base="posts/"><id>tag:example.com,2026:1</id><title>1 &lt; 2</title><link href="one"/>
          <updated>2026-02-01T08:00:00</updated><summary>plain &lt;b&gt;</summary>
          <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Hi <a href="x">there</a></p></div></content>
          <link rel="enclosure" href="f.ogg" type="audio/ogg" length="5"/></entry>
        <entry><id>2</id><author><name>Gil</name><uri>/gil</uri></author><content type="html">&lt;i&gt;x&lt;/i&gt;</content></entry>`),
    );
    expect(feed).toMatchObject({
      format: "atom", title: "A fine & feed", language: "fr", siteUrl: "https://example.com/",
      selfUrl: "https://example.com/blog/atom.xml", hubUrls: ["https://hub.example.com/"],
    });
    expect(items[0]).toMatchObject({
      id: "tag:example.com,2026:1", idSource: "atom-id", title: "1 < 2", authors: [{ name: "Fay" }],
      url: "https://example.com/blog/posts/one", updated: "2026-02-01T08:00:00.000Z", summaryText: "plain <b>",
      contentHtml: { untrustedHtml: '<p>Hi <a href="x">there</a></p>' },
      contentBaseUrl: "https://example.com/blog/posts/",
      enclosures: [{ url: "https://example.com/blog/posts/f.ogg", type: "audio/ogg", length: 5 }],
    });
    expect(items[1]).toMatchObject({ authors: [{ name: "Gil", url: "https://example.com/gil" }], contentHtml: { untrustedHtml: "<i>x</i>" } });
  });
});

describe("JSON Feed", () => {
  const json = (value: object) => JSON.stringify({ version: "https://jsonfeed.org/version/1.1", ...value });

  test("reads items, attachments, and hubs", async () => {
    const { feed, items } = await parse(
      json({
        title: "J", home_page_url: "/", hubs: [{ type: "WebSub", url: "https://hub.example.com/" }, { type: "rssCloud", url: "https://c.example.com/" }],
        authors: [{ name: "Jo" }],
        items: [{ id: 7, url: "seven", content_html: "<p>7</p>", date_published: "2026-04-05T06:07:08+02:00", attachments: [{ url: "a.mp3", mime_type: "audio/mpeg", duration_in_seconds: 5 }] }],
      }),
    );
    expect(feed).toMatchObject({ format: "json", title: "J", hubUrls: ["https://hub.example.com/"] });
    expect(items[0]).toMatchObject({
      id: "7", idSource: "json-id", url: "https://example.com/blog/seven", authors: [{ name: "Jo" }],
      published: "2026-04-05T04:07:08.000Z", enclosures: [{ url: "https://example.com/blog/a.mp3", type: "audio/mpeg", durationSeconds: 5 }],
    });
  });

  test("tolerates wrong types everywhere", async () => {
    const { items } = await parse(json({ title: 3, hubs: "x", authors: [null, 4], items: [null, 5, { id: {}, title: [], attachments: [null] }] }));
    expect(items.every((item) => item.idSource === "hash")).toBe(true);
  });
});

describe("identity", () => {
  test.each([
    ['<item><guid>g</guid><link>/l</link></item>', "guid", "g"],
    ['<item><link>/l</link><enclosure url="/e.mp3"/></item>', "enclosure", "https://example.com/e.mp3"],
    ["<item><link>/l</link></item>", "url", "https://example.com/l"],
    ["<item><title>only</title></item>", "hash", expect.stringMatching(/^sha256:[0-9a-f]{64}$/)],
  ])("identifies %s by %s", async (item, idSource, id) => {
    expect((await parse(rss(item))).items[0]).toMatchObject({ idSource, id });
  });

  const dated = (day: number, title: string) => `<item><guid>same</guid><title>${title}</title><pubDate>0${day} Jan 2026 00:00:00 GMT</pubDate></item>`;

  test("keeps the written identifier on the oldest of a shared one", async () => {
    const before = await parse(rss(dated(1, "old")));
    const after = await parse(rss(dated(2, "new") + dated(1, "old")));
    expect(after.items[1]!.id).toBe(before.items[0]!.id);
    expect(after.items[0]!.id).toMatch(/^same#[0-9a-f]{16}$/);
    expect(after.warnings).toHaveLength(1);
  });

  test("leaves an identifier with the item already seen when an undated one arrives", async () => {
    const result = await parse(rss("<item><guid>same</guid><title>new</title></item>" + dated(1, "old")));
    expect(result.items[1]!.id).toBe("same");
  });

  test("never gives two items one identifier", async () => {
    const made = (await parse(rss(dated(2, "new") + dated(1, "old")))).items[0]!.id;
    const result = await parse(rss(dated(2, "new") + dated(1, "old") + `<item><guid>${made}</guid></item>`));
    expect(new Set(result.items.map((item) => item.id)).size).toBe(3);
  });

  test("keeps items that differ only outside the fingerprint", async () => {
    const item = (summary: string) => `<item><guid>g</guid><content:encoded>c</content:encoded><description>${summary}</description></item>`;
    const result = await parse(rss(item("a") + item("b")));
    expect(new Set(result.items.map((i) => i.id)).size).toBe(2);
  });

  test("drops exact repeats", async () => {
    const result = await parse(rss(dated(1, "a") + dated(1, "a")));
    expect(result.items).toHaveLength(1);
    expect(result.warnings).toEqual(["1 repeated items were dropped"]);
  });

  test("gives the same fingerprint whatever the spacing, and shortens huge identifiers", async () => {
    const a = await parse(rss("<item><guid>g</guid><title>a  b</title></item>"));
    const b = await parse(rss(`<item><guid>${"g".repeat(5000)}</guid><title>a\nb </title></item>`));
    expect(b.items[0]!.fingerprints).toEqual(a.items[0]!.fingerprints);
    expect(b.items[0]).toMatchObject({ idSource: "guid", id: expect.stringMatching(/^sha256:/) });
  });
});

describe("limits and bad input", () => {
  const many = (count: number) => Array.from({ length: count }, (_, i) => `<item><guid>${i}</guid></item>`).join("");

  test("reads only up to maxItems", async () => {
    const result = await parse(rss(many(5)), { maxItems: 3 });
    expect(result.items.map((item) => item.id)).toEqual(["0", "1", "2"]);
    expect(result.warnings).toEqual(["only the first 3 items were read"]);
    expect((await parse(rss(many(3)), { maxItems: 3 })).warnings).toEqual([]);
  });

  test("stops keeping text beyond the budget", async () => {
    const big = `<item><guid>g</guid><description>${"x".repeat(1_000_000)}</description></item>`;
    const result = await parse(rss(big.repeat(12)));
    expect(result.items.length).toBeLessThan(9);
    expect(result.warnings[0]).toMatch(/more text than is kept/);
  });

  test("returns what arrived of a cut-off feed, and says so", async () => {
    const result = await parse(rss(many(2)).replace(/<item><guid>1[\s\S]*/, "<item><guid>1</gu"));
    expect(result.items[0]!.id).toBe("0");
    expect(result.warnings.some((w) => w.startsWith("damaged:"))).toBe(true);
  });

  test.each(["", "hello", "<html><body>no</body></html>", '{"items":[]}', "{nope", "<rss", `<a>${"<b>".repeat(500)}`])(
    "reports %j as not a feed",
    async (text) => {
      const result: ParseResult = await parseFeed({ bytes: encode(text), url: URL_ });
      expect(result.ok).toBe(false);
    },
  );

  test("passes on encoding warnings and uses the header", async () => {
    const bytes = Uint8Array.from([..."<rss version='2.0'><channel><title>caf"].map((c) => c.charCodeAt(0)).concat(0xe9, ...[..."</title></channel></rss>"].map((c) => c.charCodeAt(0))));
    const result = await parseFeed({ bytes, url: URL_, headers: new Headers({ "content-type": "text/xml; charset=iso-8859-1" }) });
    expect(result.ok && result.feed.title).toBe("café");
  });

  test("throws on a caller's mistake", async () => {
    await expect(parseFeed({ bytes: encode(""), url: "relative" })).rejects.toThrow(TypeError);
    await expect(parseFeed({ bytes: encode(""), url: URL_, maxItems: -1 })).rejects.toThrow(TypeError);
  });
});

describe("hostile input", () => {
  const atom = (body: string) => `<feed xmlns="http://www.w3.org/2005/Atom">${body}</feed>`;
  const xhtml = (body: string) => atom(`<entry><id>1</id><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">${body}</div></content></entry>`);

  test.each<[string, () => string]>([
    ["an author full of @", () => rss(`<item><author>${"@".repeat(80_000)}</author></item>`)],
    ["a run of combining marks", () => rss(`<item><title>a${"\u0316\u0301".repeat(40_000)}</title></item>`)],
    ["a deeply nested HTML title", () => atom(`<entry><title type="html"><![CDATA[${"<div>".repeat(160_000)}${"</b>".repeat(160_000)}]]></title></entry>`)],
  ])("stays quick with %s", async (_name, build) => {
    const started = Date.now();
    await parse(build());
    expect(Date.now() - started).toBeLessThan(3000);
  });

  test("cannot inject markup through a namespace name, and keeps written attribute names", async () => {
    const { items } = await parse(
      xhtml('<p xmlns:p="&gt;&lt;script&gt;" p:a="1">t</p><a xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="x&quot;&gt;">l</a>'),
    );
    expect(items[0]!.contentHtml!.untrustedHtml).toBe('<p p:a="1">t</p><a xlink:href="x&quot;&gt;">l</a>');
  });

  test("keeps XHTML text as text", async () => {
    const { items } = await parse(xhtml("&lt;img src=x onerror=alert(1)&gt;"));
    expect(items[0]!.contentHtml!.untrustedHtml).toBe("&lt;img src=x onerror=alert(1)&gt;");
    const titled = await parse(atom('<title type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">use &lt;video&gt; now</div></title>'));
    expect(titled.feed.title).toBe("use <video> now");
  });

  test.each(["javascript:alert(1)//", "file:///etc/passwd"])("never reports %s as a base", async (base) => {
    const { items } = await parse(rss(`<item xml:base="${base}"><guid>g</guid><description>x</description></item>`));
    expect(items[0]!.contentBaseUrl).toBe(URL_);
  });

  test("limits authors, and gives entries a feed author named after them", async () => {
    const authors = "<author><name>n</name></author>".repeat(50);
    const result = await parse(atom(`<entry><id>1</id></entry>${authors}`));
    expect(result.items[0]!.authors).toHaveLength(20);
  });

  test("does not merge items whose numeric identifiers cannot be read", async () => {
    const result = await parse('{"version":"https://jsonfeed.org/version/1.1","items":[{"id":1234567890123456789,"title":"a"},{"id":1234567890123456788,"title":"b"}]}');
    expect(result.items.map((item) => item.idSource)).toEqual(["hash", "hash"]);
    expect(result.warnings).toHaveLength(1);
  });

  test("names RSS 0.90 as an early format", async () => {
    const result = await parse('<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://my.netscape.com/rdf/simple/0.9/"><channel><title>n</title></channel><item><link>/1</link></item></rdf:RDF>');
    expect(result.feed).toMatchObject({ format: "rss0.9", title: "n" });
    expect(result.items).toHaveLength(1);
  });

  test("does not merge items whose identifiers overflow", async () => {
    const result = await parse('{"version":"https://jsonfeed.org/version/1.1","items":[{"id":1e400,"title":"a"},{"id":2e400,"title":"a b"}]}');
    expect(result.items.map((item) => item.idSource)).toEqual(["hash", "hash"]);
  });

  const long = `https://example.com/${"a".repeat(7900)}`;
  const numbered = (make: (i: number) => string) => Array.from({ length: 500 }, (_, i) => make(i)).join("");

  test.each<[string, () => string]>([
    ["JSON authors repeated into every item", () => `{"version":"https://jsonfeed.org/version/1.1","authors":${JSON.stringify(Array(20).fill({ url: long }))},"items":[${Array.from({ length: 500 }, (_, i) => `{"id":"${i}"}`).join()}]}`],
    ["Atom authors inherited by every entry", () => atom(`${`<author><uri>${long}</uri></author>`.repeat(20)}${numbered((i) => `<entry><id>${i}</id></entry>`)}`)],
    ["a long base resolved into many enclosures", () => rss(numbered((i) => `<item xml:base="https://example.com/${"b".repeat(1900)}/"><guid>${i}</guid>${Array.from({ length: 100 }, (_, n) => `<enclosure url="k${n}"/>`).join("")}</item>`))],
  ])("bounds what comes of %s", async (_name, build) => {
    const result = await parse(build());
    expect(JSON.stringify(result.items).length).toBeLessThan(17_000_000);
    expect(result.items.length).toBeLessThan(500);
    expect(result.warnings.some((w) => w.includes("larger than a result"))).toBe(true);
  });
});
