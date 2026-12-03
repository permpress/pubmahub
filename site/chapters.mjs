// The guide, in reading order. A chapter's reference text is the sections under `headings` in the
// README of `packageFolder`, where INTRO means the text before the first `##` heading. Written here:
// `name` for chapter lists, `title` and `titleAccent` for the two-colour page title, `lede`, and `notes`.
// A note is HTML that uses only <strong>, <em>, and <code>, so that the text files can carry it as Markdown.
import { INTRO } from "./markdown.mjs";

export const CHAPTERS = [
  {
    slug: "fetch-safely",
    name: "Fetch it safely",
    title: "Fetch it",
    titleAccent: "without trusting it",
    lede: "Feed, image, and hub addresses come from strangers. One call requests them, with checks against reaching your own network. The checks are weaker on Workers.",
    packageFolder: "safe-fetch",
    headings: [INTRO, "What every call checks", "What redirects carry", "Protection on Node", "Protection on Workers is weaker"],
    notes: [
      "<strong>An error status is a successful call.</strong> Check <code>result.status</code> yourself.",
      "On Workers, give the code that fetches strangers' addresses <em>no access</em> to private networks.",
    ],
  },
  {
    slug: "find-the-feed",
    name: "Find the feed",
    title: "Find the feed",
    titleAccent: "behind the page",
    lede: "You have the address of a web page. These calls tell you which feeds it links, and which WebSub hubs a publisher names.",
    packageFolder: "feeds",
    headings: ["Find feeds and hubs"],
    notes: [
      "<strong>A failure is not an empty list.</strong> Show the error, and let the reader try again.",
      "<code>net</code> is what you pass to <code>safeFetch</code>, so install <code>@pubmahub/safe-fetch</code> too.",
    ],
  },
  {
    slug: "read-it",
    name: "Read it",
    title: "Read it as",
    titleAccent: "a stranger wrote it",
    lede: "One parser reads RSS, Atom, and JSON Feed, podcasts included, and reports a document that is damaged or unreadable.",
    packageFolder: "feeds",
    headings: [INTRO, "Treat everything as untrusted", "Identity holds within one feed", "Dates without a zone are UTC", "Limits", "One measurement"],
    notes: [
      "Item HTML arrives <em>unsanitised</em>. Clean it before you show it.",
      "<strong>Compare identifiers within one feed only.</strong> Two feeds may use the same one.",
    ],
  },
  {
    slug: "ask-again",
    name: "Ask again, politely",
    title: "Ask again,",
    titleAccent: "only as far as needed",
    lede: "One call fetches a feed, tells you what changed, and hands back a small state to save. You decide when to call again.",
    packageFolder: "feeds",
    headings: ["Poll a feed"],
    notes: [
      "<strong>Save the items before the state,</strong> and the state only over the revision it came from.",
      "<strong>The state is plain JSON.</strong> The package sets no timer and stores nothing.",
    ],
  },
  {
    slug: "subscribe",
    name: "Subscribe to a hub",
    title: "Subscribe,",
    titleAccent: "then answer the check",
    lede: "A hub can push a feed to you. You ask, the hub checks that you meant it, and you answer.",
    packageFolder: "websub",
    headings: [INTRO, "Subscribe", "Answer the hub's checks"],
    notes: [
      "<strong>Save the state before you send.</strong> The hub may check your callback before it answers.",
      "Save each later state only over the revision it came from.",
    ],
  },
  {
    slug: "receive-and-renew",
    name: "Receive and renew",
    title: "Receive deliveries,",
    titleAccent: "renew in time",
    lede: "Each delivery gets a response and a result. A lease runs out unless you renew it.",
    packageFolder: "websub",
    headings: ["Receive deliveries", "Renew and expire", "Protect the callback"],
    notes: [
      "<strong>A good signature shows that the sender knows your secret,</strong> not that the content is safe to show.",
      "Keep polling the topic, less often, while push is active.",
    ],
  },
];

/**
 * Returns the README sections that `chapter` shows, in order, and throws when its README lacks one.
 * `packages` maps a package's folder name to an object holding its README's `file` and `sections`.
 */
export function chapterSections(chapter, packages) {
  const { file, sections } = packages.get(chapter.packageFolder);
  return chapter.headings.map((heading) => {
    if (!sections.has(heading)) {
      throw new Error(`${file} has no "## ${heading}" heading, which the "${chapter.name}" chapter needs`);
    }
    return sections.get(heading);
  });
}
