// The guide, in reading order. Each chapter's reference text comes from the named sections of a
// package README; only the title, introduction, and side notes are written here.
import { INTRO } from "./markdown.mjs";

export const CHAPTERS = [
  {
    slug: "fetch-safely",
    name: "Fetch it safely",
    title: "Fetch it",
    titleAccent: "without trusting it",
    lede: "Feed, image, and hub addresses come from strangers. One call requests them and refuses the ones that lead into your own network.",
    packageName: "safe-fetch",
    sections: [INTRO, "What every call checks", "What redirects carry", "Protection on Node", "Protection on Workers is weaker"],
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
    lede: "A reader gives you a web page. These calls tell you which feeds it links, and which hubs will push their changes.",
    packageName: "feeds",
    sections: ["Find feeds and hubs"],
    notes: [
      "<strong>A failure is not an empty list.</strong> Show the error, and let the reader try again.",
      "Paths such as <code>/feed</code> are never guessed.",
    ],
  },
  {
    slug: "read-it",
    name: "Read it",
    title: "Read it as",
    titleAccent: "a stranger wrote it",
    lede: "One parser reads RSS, Atom, and JSON Feed, podcasts included, and reports what it had to leave out.",
    packageName: "feeds",
    sections: [INTRO, "Treat everything as untrusted", "Identity holds within one feed", "Dates without a zone are UTC", "Limits", "One measurement"],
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
    packageName: "feeds",
    sections: ["Poll a feed"],
    notes: [
      "<strong>The state is plain JSON.</strong> The package sets no timer and stores nothing.",
      "A changed body often repeats items. Compare their identifiers with what you stored.",
    ],
  },
  {
    slug: "subscribe",
    name: "Subscribe to a hub",
    title: "Subscribe,",
    titleAccent: "then answer the check",
    lede: "A hub can push a feed to you. You ask, the hub checks that you meant it, and you answer.",
    packageName: "websub",
    sections: [INTRO, "Subscribe", "Answer the hub's checks"],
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
    packageName: "websub",
    sections: ["Receive deliveries", "Renew and expire", "Protect the callback"],
    notes: [
      "<strong>A signature proves who sent it,</strong> not that the content is safe to show.",
      "Keep polling the topic, less often, while push is active.",
    ],
  },
];
