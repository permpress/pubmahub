// A small tree for one item or the feed's own details, built as the document is read
// and dropped once mapped.

import type { XmlElement } from "./xml.ts";

export interface Node {
  element: XmlElement;
  children: (Node | string)[];
}

export function elements(node: Node, ns: string | readonly string[], name: string): Node[] {
  const spaces = typeof ns === "string" ? [ns] : ns;
  return node.children.filter(
    (child): child is Node => typeof child !== "string" && child.element.name === name && spaces.includes(child.element.ns),
  );
}

export function first(node: Node, ns: string | readonly string[], name: string): Node | undefined {
  return elements(node, ns, name)[0];
}

/** All the text inside, ignoring markup. */
export function textOf(node: Node | undefined): string {
  if (!node) return "";
  return node.children.map((child) => (typeof child === "string" ? child : textOf(child))).join("");
}

const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

function serialise(node: Node): string {
  const { element } = node;
  const name = element.ns === "xhtml" ? element.name : element.tag;
  const attributes = [...element.attributes].map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`).join("");
  if (node.children.length === 0 && VOID.has(name)) return `<${name}${attributes}>`;
  return `<${name}${attributes}>${node.children.map((c) => (typeof c === "string" ? escapeText(c) : serialise(c))).join("")}</${name}>`;
}

/**
 * The HTML an element holds. Escaped or CDATA content arrives as text and is returned as
 * it is; markup written directly inside the element is put back together.
 */
export function htmlOf(node: Node): string {
  if (node.children.every((child) => typeof child === "string")) return node.children.join("");
  return node.children.map((c) => (typeof c === "string" ? escapeText(c) : serialise(c))).join("");
}
