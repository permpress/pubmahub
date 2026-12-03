import { describe, expect, test } from "vitest";
import { readXml, XmlError, type XmlElement } from "../src/xml.ts";

const BASE = "https://example.com/feed.xml";

function read(document: string, size = document.length || 1) {
  const events: string[] = [];
  const elements: XmlElement[] = [];
  let text = "";
  const flush = () => {
    if (text) events.push(`"${text}"`);
    text = "";
  };
  const chunks: string[] = [];
  for (let at = 0; at < document.length; at += size) chunks.push(document.slice(at, at + size));
  const outcome = readXml(chunks, { baseUrl: BASE, maxDepth: 20 }, {
    open(element) {
      flush();
      elements.push(element);
      events.push(`<${element.tag}>`);
    },
    text: (piece) => void (text += piece),
    close(element) {
      flush();
      events.push(`</${element.tag}>`);
    },
  });
  return { events: events.join(""), elements, ...outcome };
}

// Everything is read whole and again one character at a time.
describe.each([["whole", 100_000], ["in single characters", 1]])("reading %s", (_name, size) => {
  const run = (document: string) => read(document, size);

  test("reports elements and decoded text", () => {
    const result = run('<?xml version="1.0"?><!-- c --><a><b/><c>1 &amp; &#233;<![CDATA[<i>&amp;</i>]]></c></a>');
    expect(result.events).toBe('<a><b></b><c>"1 & é<i>&amp;</i>"</c></a>');
    expect(result).toMatchObject({ damaged: false, warnings: [] });
  });

  test("keeps unknown entities and bare ampersands as written", () => {
    expect(run("<a>x&nbsp;y & z 1 < 2</a>").events).toBe('<a>"x&nbsp;y & z 1 < 2"</a>');
  });

  test.each([
    '<!DOCTYPE a><a>t</a>',
    '<!DOCTYPE a PUBLIC "-//x//y" "http://example.com/a>b.dtd"><a>t</a>',
    '<?xml version="1.0"?>\n<!-- > --><!doctype a [ <!ENTITY e "</a><evil/>"> ]><a>t</a>',
    "<!DOCTYPE a [ <!-- ]> \" --> <?pi ]> ?> <!ENTITY e ']><evil/>'> ]><a>t</a>",
  ])("drops the document type in %j", (document) => {
    const result = run(document);
    expect(result.events).toBe('<a>"t"</a>');
    expect(result.damaged).toBe(false);
  });

  test("never expands a defined entity", () => {
    const bomb = '<!DOCTYPE a [<!ENTITY x "xxxxxxxxxx"><!ENTITY y "&x;&x;&x;&x;&x;">]><a>&y;</a>';
    expect(run(bomb).events).toBe('<a>"&y;"</a>');
  });

  test.each([
    "<a><b>hel",
    "<a><b>hi</b><c att='",
    "<a><b>hi</b><c",
    "<a><b>hi</b></a",
    "<a><b/><!-- x </b></a>",
    "<a><b><![CDATA[x </b></a>",
    '<a><b x="1></b><c/></a>',
    "<a><b><br></b><c/></a>",
  ])("marks %j as damaged", (document) => {
    const result = run(document);
    expect(result.damaged).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  test("marks a document cut off inside its document type", () => {
    expect(run('<!DOCTYPE a [<!ENTITY x "<evil/>').events).toBe("");
    expect(run('<!DOCTYPE a [<!ENTITY x "<evil/>').damaged).toBe(true);
  });
});

describe("namespaces and bases", () => {
  test("names elements by namespace, whatever the prefix", () => {
    const { elements } = read(
      '<f:feed xmlns:f="http://www.w3.org/2005/Atom" xmlns:pod="http://www.itunes.com/DTDs/Podcast-1.0.dtd"><pod:duration/><media:content/><zz:y/><x xmlns="urn:other" a="1" xml:lang="en"/></f:feed>',
    );
    expect(elements.map((e) => `${e.ns}|${e.name}`)).toEqual([
      "atom|feed", "itunes|duration", "media|content", "undeclared:zz|y", "urn:other|x",
    ]);
    expect([...elements.at(-1)!.attributes]).toEqual([["a", "1"], ["xml:lang", "en"]]);
  });

  test("ends a declaration with its element", () => {
    const { elements } = read('<a><b xmlns="http://www.w3.org/2005/Atom"><c/></b><d/></a>');
    expect(elements.map((e) => e.ns)).toEqual(["", "atom", "atom", ""]);
  });

  test("resolves nested xml:base against the document address", () => {
    const { elements } = read('<a><b xml:base="/blog/"><c xml:base="2026/"/></b><d xml:base="http://["/></a>');
    expect(elements.map((e) => e.base)).toEqual([
      BASE, "https://example.com/blog/", "https://example.com/blog/2026/", BASE,
    ]);
  });

  test("is not confused by names that exist on every object", () => {
    const { elements } = read('<constructor:a xmlns:__proto__="urn:p" __proto__:x="1" toString="2"><__proto__:b/></constructor:a>');
    expect(elements.map((e) => e.ns)).toEqual(["undeclared:constructor", "urn:p"]);
  });
});

describe("limits", () => {
  test("refuses nesting beyond the limit, quickly", () => {
    expect(() => read("<a>".repeat(100_000))).toThrow(XmlError);
  });

  test("refuses an endless prolog", () => {
    expect(() => read(`<!--${"x".repeat(300_000)}`, 4096)).toThrow(XmlError);
  });

  test("stops when asked, without calling the rest damaged", () => {
    const seen: string[] = [];
    const outcome = readXml(["<a><i/><i/>", "<i/></a>"], { baseUrl: BASE, maxDepth: 20 }, {
      open: (element) => void seen.push(element.name),
      text() {},
      close: (element) => (element.name === "i" ? "stop" : undefined),
    });
    expect(outcome).toMatchObject({ stopped: true, damaged: false });
    expect(seen).toEqual(["a", "i"]);
  });
});
