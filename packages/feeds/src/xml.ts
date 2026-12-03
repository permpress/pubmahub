import { Parser, type ParserOptions } from "htmlparser2";
import { withoutDoctype } from "./doctype.ts";
import { MarkupCheck } from "./markup.ts";
import { keyForUndeclared, keyForUri } from "./namespaces.ts";

/** Content before the root element longer than this is refused. */
const PROLOG_LIMIT = 256 * 1024;
const WARNING_LIMIT = 5;

export interface XmlElement {
  /** Namespace key (see namespaces.ts), or "" for none. */
  ns: string;
  name: string;
  /** The name as written, for putting markup back together. */
  tag: string;
  /** Keyed "name", or "ns:name" for a prefixed attribute. */
  attributes: ReadonlyMap<string, string>;
  /** Attributes under the names as written, without namespace declarations. */
  written: ReadonlyArray<readonly [name: string, value: string]>;
  /** The base for relative addresses here: xml:base, else inherited. */
  base: string;
}

/** Return "stop" to end reading. */
export interface XmlHandlers {
  open(element: XmlElement): void | "stop";
  text(text: string): void | "stop";
  /** `isCutOff` marks an element the document ended inside. */
  close(element: XmlElement, isCutOff: boolean): void | "stop";
}

export interface XmlOutcome {
  /** True when the document was cut off or badly nested, so content may be missing. */
  damaged: boolean;
  warnings: string[];
  stopped: boolean;
}

export class XmlError extends Error {}

/** Longer namespace names and base addresses are ignored: each is repeated into every key or child. */
const URI_LIMIT = 1024;
const BASE_LIMIT = 2048;
const DECLARATION_LIMIT = 64;

/** Prefix declarations, chained to the enclosing ones; "" is the default namespace. */
interface Scope {
  own: ReadonlyMap<string, string>;
  outer: Scope | undefined;
}

interface Frame {
  element: XmlElement;
  scope: Scope | undefined;
}

function lookup(scope: Scope | undefined, prefix: string): string | undefined {
  for (let at = scope; at; at = at.outer) {
    const key = at.own.get(prefix);
    if (key !== undefined) return key;
  }
  return undefined;
}

function split(qualified: string): [prefix: string, local: string] {
  const colon = qualified.indexOf(":");
  return colon < 0 ? ["", qualified] : [qualified.slice(0, colon), qualified.slice(colon + 1)];
}

function resolveBase(value: string | undefined, parent: string): string {
  if (value === undefined || value.length > BASE_LIMIT) return parent;
  const resolved = URL.parse(value.trim(), parent)?.href;
  return resolved !== undefined && resolved.length <= BASE_LIMIT ? resolved : parent;
}

function frame(tag: string, raw: Record<string, string>, outer: Scope | undefined, base: string): Frame {
  const entries = Object.entries(raw);
  const own = new Map<string, string>();
  for (const [name, uri] of entries) {
    if (name !== "xmlns" && !name.startsWith("xmlns:")) continue;
    if (own.size < DECLARATION_LIMIT && uri.length <= URI_LIMIT) own.set(name.slice(6), uri === "" ? "" : keyForUri(uri));
  }
  const scope = own.size > 0 ? { own, outer } : outer;
  const keyOf = (prefix: string) => lookup(scope, prefix) ?? (prefix === "" ? "" : keyForUndeclared(prefix));
  const attributes = new Map<string, string>();
  const written = entries.filter(([name]) => name !== "xmlns" && !name.startsWith("xmlns:"));
  for (const [name, value] of written) {
    const [prefix, local] = split(name);
    // An unprefixed attribute belongs to no namespace, whatever the default is.
    attributes.set(prefix === "" ? local : `${prefix === "xml" ? "xml" : keyOf(prefix)}:${local}`, value);
  }
  const [prefix, name] = split(tag);
  return { scope, element: { ns: keyOf(prefix), name, tag, attributes, written, base: resolveBase(attributes.get("xml:base"), base) } };
}

/**
 * Reads XML from strangers. Custom entities are never expanded, nesting is limited,
 * and damage the tokenizer would pass over in silence is reported.
 */
export function readXml(
  chunks: Iterable<string>,
  options: { baseUrl: string; maxDepth: number },
  handlers: XmlHandlers,
): XmlOutcome {
  const stack: Frame[] = [];
  const outcome: XmlOutcome = { damaged: false, warnings: [], stopped: false };

  const damage = (warning: string) => {
    outcome.damaged = true;
    const text = warning.slice(0, 100);
    if (outcome.warnings.length < WARNING_LIMIT && !outcome.warnings.includes(text)) outcome.warnings.push(text);
  };
  /** True once all input has arrived, when anything still open was cut off. */
  let isAtEnd = false;
  const heed = (answer: void | "stop") => {
    if (answer !== "stop") return;
    outcome.stopped = true;
    tokenizer.pause();
  };

  const settings: ParserOptions = { xmlMode: true, decodeEntities: true };
  const tokenizer: Parser = new Parser(
    {
      onopentag(tag, attributes) {
        if (outcome.stopped) return;
        if (stack.length >= options.maxDepth) throw new XmlError(`elements are nested more than ${options.maxDepth} deep`);
        const parent = stack.at(-1);
        const opened = frame(tag, attributes, parent?.scope, parent?.element.base ?? options.baseUrl);
        stack.push(opened);
        heed(handlers.open(opened.element));
      },
      ontext(text) {
        if (!outcome.stopped && stack.length > 0) heed(handlers.text(text));
      },
      onclosetag() {
        if (outcome.stopped) return;
        const closed = stack.pop();
        if (closed) heed(handlers.close(closed.element, isAtEnd));
      },
      onprocessinginstruction(name, data) {
        // A document type that reaches the tokenizer would be cut at its first ">", and the
        // rest of its entity definitions read as elements. Nothing after it can be trusted.
        if (name.startsWith("!") && /doctype|<|\[/i.test(data.slice(1))) {
          throw new XmlError("a document type declaration appears where none belongs");
        }
      },
    },
    settings,
  );

  const check = new MarkupCheck(damage);
  const feed = (text: string) => {
    check.write(text);
    tokenizer.write(text);
  };

  // What precedes the root is gathered until any document type in it can be removed.
  let prolog: string | null = "";
  let retryAt = 0;
  const settle = () => {
    const cleaned = withoutDoctype(prolog!);
    if (cleaned === null) return false;
    prolog = null;
    feed(cleaned);
    return true;
  };
  for (const chunk of chunks) {
    if (prolog === null) feed(chunk);
    else {
      prolog += chunk;
      // Waiting for the text to double keeps tiny pieces from making this quadratic.
      if (prolog.length >= retryAt && !settle()) retryAt = prolog.length * 2;
      if (prolog !== null && prolog.length > PROLOG_LIMIT) throw new XmlError("no root element near the start");
    }
    if (outcome.stopped) return outcome;
  }
  if (prolog !== null && !settle()) {
    // No root arrived. An unfinished document type must not reach the tokenizer.
    if (/<!DOCTYPE/i.test(prolog!)) damage("the document ends before its root element");
    else feed(prolog!);
  }
  if (!outcome.stopped) {
    isAtEnd = true;
    tokenizer.end();
    check.end();
  }
  return outcome;
}
