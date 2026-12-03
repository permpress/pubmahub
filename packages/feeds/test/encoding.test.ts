import { describe, expect, test } from "vitest";
import { chooseEncoding, decodeChunks } from "../src/encoding.ts";

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...ascii(p)] : p)));
const typed = (value: string) => new Headers({ "content-type": value });
const decode = (input: Uint8Array, headers?: Headers, size?: number) =>
  [...decodeChunks(input, chooseEncoding(input, headers).label, size)].join("");

const latin = bytes('<?xml version="1.0" encoding="ISO-8859-1"?><a>caf', [0xe9], "</a>");

describe("choosing an encoding", () => {
  test("defaults to UTF-8", () => {
    expect(chooseEncoding(ascii("<a/>"))).toEqual({ label: "utf-8", warnings: [] });
  });

  test.each([
    [[0xef, 0xbb, 0xbf, 0x3c], "utf-8"],
    [[0xff, 0xfe, 0x3c, 0x00], "utf-16le"],
    [[0xfe, 0xff, 0x00, 0x3c], "utf-16be"],
    [[0x3c, 0x00, 0x61, 0x00], "utf-16le"],
    [[0x00, 0x3c, 0x00, 0x61], "utf-16be"],
  ])("reads %j as %s, over any header", (start, label) => {
    expect(chooseEncoding(Uint8Array.from(start), typed("text/xml; charset=koi8-r")).label).toBe(label);
  });

  test("uses the XML declaration", () => {
    expect(decode(latin)).toContain("café");
  });

  test("prefers the HTTP charset to the declaration", () => {
    expect(chooseEncoding(latin, typed('application/rss+xml; charset="KOI8-R"')).label).toBe("koi8-r");
  });

  test("accepts a charset in single quotes", () => {
    expect(chooseEncoding(latin, typed("text/xml; charset='koi8-r'"))).toEqual({ label: "koi8-r", warnings: [] });
  });

  test("distrusts a UTF-8 header the bytes contradict", () => {
    const choice = chooseEncoding(latin, typed("text/xml; charset=utf-8"));
    expect(choice.label).toBe("windows-1252");
    expect(choice.warnings).toHaveLength(1);
  });

  test("warns about bytes nothing explains", () => {
    const choice = chooseEncoding(bytes("<a>", [0xe9], "</a>"));
    expect(choice).toMatchObject({ label: "utf-8", warnings: ["the bytes are not valid UTF-8"] });
  });

  test("skips an unknown label with a warning", () => {
    const choice = chooseEncoding(latin, typed("text/xml; charset=klingon"));
    expect(choice.label).toBe("windows-1252");
    expect(choice.warnings).toEqual(["unsupported encoding: klingon"]);
  });

  test("ignores a UTF-16 claim written in single bytes", () => {
    expect(chooseEncoding(ascii('<?xml version="1.0" encoding="UTF-16"?><a/>')).label).toBe("utf-8");
  });

  test.each([
    ["shift_jis", [0x93, 0xfa, 0x96, 0x7b], "日本"],
    ["euc-kr", [0xc7, 0xd1, 0xb1, 0xdb], "한글"],
    ["gb18030", [0xd6, 0xd0, 0xce, 0xc4], "中文"],
    ["big5", [0xa4, 0xa4, 0xa4, 0xe5], "中文"],
    ["windows-1251", [0xcc, 0xe8, 0xf0], "Мир"],
  ])("decodes %s even when characters straddle pieces", (label, encoded, text) => {
    expect(decode(bytes(encoded), typed(`text/xml; charset=${label}`), 1)).toBe(text);
  });
});
