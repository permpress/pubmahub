// Removes the document type declaration before tokenizing. The tokenizer would end it
// at the first ">", turning markup inside an entity value into real elements.

const OPENINGS = ["<!DOCTYPE", "<!--"];
/** What can follow "<" to start an element. */
const NAME_START = /^<[A-Za-z_:\u0080-\uffff]/;

/** Where the text after `close` begins, or -1 if `close` has not arrived. */
function after(text: string, close: string, from: number): number {
  const at = text.indexOf(close, from);
  return at < 0 ? -1 : at + close.length;
}

/** The end of the declaration starting at `from`, or -1 if it is incomplete. */
function declarationEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from + 2; i < text.length; i++) {
    const char = text[i]!;
    if (char === '"' || char === "'") {
      i = text.indexOf(char, i + 1);
    } else if (text.startsWith("<!--", i)) {
      i = after(text, "-->", i + 4) - 1;
    } else if (text.startsWith("<?", i)) {
      i = after(text, "?>", i + 2) - 1;
    } else if (char === "[") depth++;
    else if (char === "]") depth--;
    else if (char === ">" && depth <= 0) return i + 1;
    if (i < 0) return -1;
  }
  return -1;
}

/**
 * Looks through what precedes the root element. Returns the text without any document
 * type, or null when more input is needed to find the root.
 */
export function withoutDoctype(text: string): string | null {
  let kept = "";
  let copied = 0;
  let at = 0;
  for (;;) {
    const open = text.indexOf("<", at);
    if (open < 0) return null;
    const start = text.slice(open, open + 9).toUpperCase();
    if (text.startsWith("<!--", open)) at = after(text, "-->", open + 4);
    else if (text.startsWith("<?", open)) at = after(text, "?>", open + 2);
    else if (start === "<!DOCTYPE") {
      at = declarationEnd(text, open);
      if (at >= 0) {
        kept += text.slice(copied, open);
        copied = at;
      }
    } else if (NAME_START.test(start)) return kept + text.slice(copied);
    else if (start === "<" || (start.length < 9 && OPENINGS.some((opening) => opening.startsWith(start)))) return null;
    // Anything else is junk before the root, not the root: look further.
    else at = open + 1;
    if (at < 0) return null;
  }
}
