// The tokenizer recovers from broken markup without saying so, and content can vanish
// as it does. This follows the same input by stricter rules and reports what is wrong.
// It never changes what is read.

const NAME_START = /[A-Za-z_:\u0080-\uffff]/;
const SPACE = /\s/;
const NAME_LIMIT = 256;
const OPEN_LIMIT = 1000;

/** Constructs whose insides are skipped up to their closing mark. */
const SKIPPED = { comment: "-->", cdata: "]]>", instruction: "?>" } as const;

type State = "text" | "open" | "tag" | keyof typeof SKIPPED;

export class MarkupCheck {
  private state: State = "text";
  /** Characters after "<" while the construct is still unknown. */
  private opening = "";
  private name = "";
  private closing = false;
  private named = false;
  private quote = "";
  /** The last character that was not space, inside a tag but outside quotes. */
  private last = "";
  private justQuoted = false;
  /** The end of the previous piece, for closing marks split across pieces. */
  private tail = "";
  private readonly open: string[] = [];
  private roots = 0;
  private readonly report: (problem: string) => void;

  constructor(report: (problem: string) => void) {
    this.report = report;
  }

  write(text: string): void {
    let at = 0;
    while (at < text.length) {
      if (this.state === "text") {
        const found = text.indexOf("<", at);
        if (found < 0) return;
        this.state = "open";
        this.opening = "";
        at = found + 1;
      } else if (this.state === "open") at = this.classify(text, at);
      else if (this.state === "tag") this.inTag(text[at++]!);
      else at = this.skip(text, at, this.state);
    }
  }

  /** Call when the input is complete. */
  end(): void {
    if (this.state === "tag" || (this.state === "open" && this.opening !== "")) this.report("the document ends inside a tag");
    else if (this.state === "comment" || this.state === "cdata" || this.state === "instruction") {
      this.report(`the document ends inside a ${this.state === "cdata" ? "CDATA section" : this.state}`);
    }
    const unclosed = this.open.at(-1);
    if (unclosed !== undefined) this.report(`<${unclosed}> was never closed`);
    if (this.roots === 0) this.report("the document has no root element");
  }

  private classify(text: string, at: number): number {
    const char = text[at]!;
    if (this.opening === "") {
      if (char === "?") return this.enter("instruction", at + 1);
      if (char === "/" || NAME_START.test(char)) {
        this.state = "tag";
        this.closing = char === "/";
        this.name = this.closing ? "" : char;
        this.named = false;
        this.quote = "";
        this.last = char;
        this.justQuoted = false;
        return at + 1;
      }
      // A "<" followed by anything else is ordinary text, as in "1 < 2".
      if (char !== "!") {
        this.state = "text";
        return at;
      }
    }
    this.opening += char;
    if (this.opening === "!--") return this.enter("comment", at + 1);
    if (this.opening === "![CDATA[") return this.enter("cdata", at + 1);
    if ("!--".startsWith(this.opening) || "![CDATA[".startsWith(this.opening)) return at + 1;
    this.report("a declaration appears where none belongs");
    this.state = "text";
    return at;
  }

  private enter(state: keyof typeof SKIPPED, at: number): number {
    this.state = state;
    this.tail = "";
    return at;
  }

  private skip(text: string, at: number, state: keyof typeof SKIPPED): number {
    const mark = SKIPPED[state];
    const joined = this.tail + text.slice(at);
    const found = joined.indexOf(mark);
    const body = found < 0 ? joined : joined.slice(0, found);
    if (state === "cdata" && body.includes("<![CDATA[")) this.report("a CDATA section opens inside another");
    if (found < 0) {
      // Long enough to catch both the closing mark and a nested opening split across pieces.
      this.tail = joined.slice(-8);
      return text.length;
    }
    this.state = "text";
    return at + found + mark.length - this.tail.length;
  }

  private inTag(char: string): void {
    if (char === "<") {
      this.report("a tag contains <");
      this.state = "open";
      this.opening = "";
      return;
    }
    if (this.quote !== "") {
      if (char === this.quote) {
        this.quote = "";
        this.justQuoted = true;
        this.last = char;
      }
      return;
    }
    if (char === ">") return this.finishTag();
    const space = SPACE.test(char);
    if (this.justQuoted && !space && char !== "/") this.report("an attribute is badly quoted");
    this.justQuoted = false;
    if (!this.named) {
      if (space || (char === "/" && this.name !== "")) this.named = true;
      else if (this.name.length < NAME_LIMIT) this.name += char;
    } else if (this.closing && !space) this.report("an end tag contains more than a name");
    else if (char === '"' || char === "'") {
      if (this.last === "=") this.quote = char;
      else this.report("an attribute is badly quoted");
    }
    if (!space) this.last = char;
  }

  private finishTag(): void {
    this.state = "text";
    if (this.closing) {
      const found = this.open.lastIndexOf(this.name);
      if (found !== this.open.length - 1 || found < 0) this.report(`</${this.name}> does not match`);
      if (found >= 0) this.open.length = found;
      return;
    }
    this.roots++;
    if (this.last !== "/" && this.open.length < OPEN_LIMIT) this.open.push(this.name);
  }
}
