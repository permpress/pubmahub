import { Parser } from "htmlparser2";

type Loose<T> = { [K in keyof T]: T[K] | undefined };

/** The object without its absent fields. */
export function present<T extends object>(value: Loose<T>): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** The trimmed string, or undefined when there is nothing in it. */
export function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

const ADDRESS_LIMIT = 8192;

/** An absolute HTTP(S) address. Other schemes, such as javascript:, are dropped. */
export function webAddress(value: string | undefined, base: string): string | undefined {
  const text = clean(value);
  if (text === undefined || text.length > ADDRESS_LIMIT) return undefined;
  const url = URL.parse(text, base);
  return url && (url.protocol === "http:" || url.protocol === "https:") ? url.href : undefined;
}

/** The normalised address, or a TypeError: callers must say where a document came from. */
export function requireWebAddress(value: string): string {
  // Nothing relative resolves against "invalid:", so only an absolute address passes.
  const url = webAddress(value, "invalid:");
  if (url === undefined) throw new TypeError(`not an absolute http or https address: ${value.slice(0, 100)}`);
  return url;
}

// Offsets for zone names that feeds use and Date does not read.
const ZONES: Record<string, string> = {
  UT: "+0000", UTC: "+0000", Z: "+0000", WET: "+0000", BST: "+0100", CET: "+0100", CEST: "+0200",
  EET: "+0200", EEST: "+0300", MSK: "+0300", JST: "+0900", KST: "+0900", AEST: "+1000", AEDT: "+1100",
};
const ISO = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?)?$/i;
const RFC = /^(?:[a-z]+,?\s+)?(\d{1,2}[\s-]+[a-z]{3,}[\s-]+\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)\s*([a-z]+|[+-]\d{2}:?\d{2})?$/i;

/** The date as ISO 8601, reading a time without a zone as UTC, so every machine agrees. */
export function isoDate(value: string | undefined): string | undefined {
  const text = clean(value);
  if (text === undefined || text.length > 64) return undefined;
  let readable: string | undefined;
  const iso = ISO.exec(text);
  const rfc = RFC.exec(text);
  if (iso) readable = iso[2] ? `${iso[1]}T${iso[2]}${iso[3]?.toUpperCase() ?? "Z"}` : iso[1];
  else if (rfc) {
    const zone = rfc[2]?.toUpperCase() ?? "+0000";
    readable = `${rfc[1]} ${ZONES[zone] ?? zone}`;
  }
  const time = readable === undefined ? Number.NaN : Date.parse(readable);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

/** Seconds from "90", "1:30", or "0:01:30". */
export function seconds(value: string | undefined): number | undefined {
  const parts = clean(value)?.split(":");
  if (!parts || parts.length > 3 || !parts.every((part) => /^\d+(\.\d+)?$/.test(part))) return undefined;
  const total = parts.reduce((sum, part) => sum * 60 + Number(part), 0);
  return Number.isFinite(total) ? Math.round(total) : undefined;
}

export function size(value: string | undefined): number | undefined {
  const text = clean(value);
  const number = text && /^\d+$/.test(text) ? Number(text) : 0;
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

/** Reading deeply nested HTML takes quadratic time, and a title is short. */
const HTML_TITLE_LIMIT = 8192;

/** The words of an HTML title, for a field that must be plain text. */
export function textOfHtml(html: string): string {
  let text = "";
  const parser = new Parser({ ontext: (piece) => void (text += piece) }, { decodeEntities: true });
  parser.end(html.slice(0, HTML_TITLE_LIMIT));
  return text;
}
