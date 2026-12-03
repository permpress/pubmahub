import { Parser, type ParserOptions } from "htmlparser2";
import { withoutDoctype } from "./doctype.ts";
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
  /** The base for relative addresses here: xml:base, else inherited. */
  base: string;
}

/** Return "stop" to end reading. */
export interface XmlHandlers {
  open(element: XmlElement): void | "stop";
  text(text: string): void | "stop";
  close(element: XmlElement): void | "stop";
}

export interface XmlOutcome {
  /** True when the document was cut off or badly nested, so content may be missing. */
  damaged: boolean;
  warnings: string[];
  stopped: boolean;
}

export class XmlError extends Error {}

/** The tokenizer reports a self-closing tag like a missing end tag; this tells them apart. */
class Tokenizer extends Parser {
  selfClosing = false;
  override onselfclosingtag(endIndex: number): void {
    this.selfClosing = true;
    super.onselfclosingtag(endIndex);
    this.selfClosing = false;
  }
}

interface Frame {
  element: XmlElement;
  /** Prefix to namespace key; "" is the default namespace. */
  scope: ReadonlyMap<string, string>;
}

function split(qualified: string): [prefix: string, local: string] {
  const colon = qualified.indexOf(":");
  return colon < 0 ? ["", qualified] : [qualified.slice(0, colon), qualified.slice(colon + 1)];
}

function resolveBase(value: string | undefined, parent: string): string {
  if (value === undefined) return parent;
  return URL.parse(value.trim(), parent)?.href ?? parent;
}

function frame(tag: string, raw: Record<string, string>, parent: { scope: ReadonlyMap<string, string>; base: string }): Frame {
  const entries = Object.entries(raw);
  const declarations = entries.filter(([name]) => name === "xmlns" || name.startsWith("xmlns:"));
  let scope = parent.scope;
  if (declarations.length > 0) {
    const next = new Map(scope);
    for (const [name, uri] of declarations) next.set(name.slice(6), uri === "" ? "" : keyForUri(uri));
    scope = next;
  }
  const keyOf = (prefix: string) => scope.get(prefix) ?? (prefix === "" ? "" : keyForUndeclared(prefix));
  const attributes = new Map<string, string>();
  for (const [name, value] of entries) {
    if (name === "xmlns" || name.startsWith("xmlns:")) continue;
    const [prefix, local] = split(name);
    // An unprefixed attribute belongs to no namespace, whatever the default is.
    attributes.set(prefix === "" ? local : `${prefix === "xml" ? "xml" : keyOf(prefix)}:${local}`, value);
  }
  const [prefix, name] = split(tag);
  const base = resolveBase(attributes.get("xml:base"), parent.base);
  return { scope, element: { ns: keyOf(prefix), name, tag, attributes, base } };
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
  const root = { scope: new Map<string, string>(), base: options.baseUrl };

  const damage = (warning: string) => {
    outcome.damaged = true;
    if (outcome.warnings.length < WARNING_LIMIT && !outcome.warnings.includes(warning)) outcome.warnings.push(warning);
  };
  const heed = (answer: void | "stop") => {
    if (answer !== "stop") return;
    outcome.stopped = true;
    tokenizer.pause();
  };

  const settings: ParserOptions = { xmlMode: true, decodeEntities: true };
  const tokenizer: Tokenizer = new Tokenizer(
    {
      onopentag(tag, attributes) {
        if (outcome.stopped) return;
        if (stack.length >= options.maxDepth) throw new XmlError(`elements are nested more than ${options.maxDepth} deep`);
        const opened = frame(tag, attributes, stack.length ? { scope: stack.at(-1)!.scope, base: stack.at(-1)!.element.base } : root);
        stack.push(opened);
        heed(handlers.open(opened.element));
      },
      ontext(text) {
        if (!outcome.stopped && stack.length > 0) heed(handlers.text(text));
      },
      onclosetag(tag, implied) {
        if (outcome.stopped) return;
        const closed = stack.pop();
        if (!closed) return;
        if (implied && !tokenizer.selfClosing) damage(`<${tag.slice(0, 40)}> was never closed`);
        heed(handlers.close(closed.element));
      },
    },
    settings,
  );

  let prolog: string | null = "";
  for (const chunk of chunks) {
    if (prolog === null) tokenizer.write(chunk);
    else {
      prolog += chunk;
      const cleaned = withoutDoctype(prolog);
      if (cleaned !== null) {
        prolog = null;
        tokenizer.write(cleaned);
      } else if (prolog.length > PROLOG_LIMIT) throw new XmlError("no root element near the start");
    }
    if (outcome.stopped) return outcome;
  }
  // A document too short to settle the question has no room for a document type and a root.
  if (prolog !== null) {
    if (/<!DOCTYPE/i.test(prolog)) damage("the document ends before its root element");
    else tokenizer.write(prolog);
  }
  if (!outcome.stopped) tokenizer.end();
  return outcome;
}
