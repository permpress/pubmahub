# No surveyed feed parser meets the plan, so we map feeds over a tokenizer

Survey by a research agent, December 2026. It is not fact-checked claim by claim. Versions are those at least seven days old on 2026-12-03, and advisory counts are as the agent found them.

## What was compared

| Package | Licence | What ruled it in or out |
|---|---|---|
| fast-xml-parser 5.12.1 | MIT | Expands custom entities by default; damaged markup in a title swallowed an item's ID |
| feedsmith 3.1.0 | MIT | Closest fit; builds the whole tree and threw on damaged or cut-off input |
| @rowanmanning/feed-parser 2.1.5 | MIT | Merges ID sources; slow and large on a big feed |
| @extractus/feed-extractor 8.0.4 | MIT | Expands custom entities; merges ID sources |
| rss-parser 3.13.0 | MIT | No release since 2023; needs Node compatibility on Workers |
| feedparser 2.6.1 | MIT | Ran out of memory with a 128 MB heap |
| saxes 6.0.0 | ISC | Archived; lost the rest of a document after a bare ampersand |
| sax 1.6.1 | BlueOak-1.0.0 | A bare ampersand swallowed a closing tag |
| htmlparser2 12.0.0 | MIT, with BSD-2-Clause and MIT dependencies | Streams, tolerates damage, and leaves custom entities literal |

## What was measured

Node 24 on one Mac, with a synthetic 34 MB feed of 3,000 episodes. Peak process memory stands in for a Workers isolate, which was not measured; baseline was about 80 to 96 MB.

| Reader | CPU | Peak memory |
|---|---|---|
| htmlparser2, minimal mapping, all items | 0.23 s | 192 MB |
| htmlparser2, stopping at 500 items | 0.08 s | 111 MB |
| feedsmith | 0.28 s | 215 MB |

Memory is the constraint, not time. Item and retained-text caps are therefore required.

## Choose htmlparser2 and guard it

Recommendation: use [htmlparser2](https://github.com/fb55/htmlparser2) in XML mode as a streaming tokenizer. It needs these guards.

- **Remove the document type declaration first.** The tokenizer ends it at the first `>`, so markup inside an entity value appeared as real elements.
- **Cap depth.** Deep nesting costs quadratic time.
- **Detect silent recovery.** Cut-off input and unclosed quotes, comments, or CDATA can drop items without an error. Warn when elements are closed implicitly.
- **Do namespaces, `xml:base`, and ID provenance ourselves.**

The agent also reported that the Workers runtime's `TextDecoder` accepted common legacy encodings locally. Only some sample bytes were checked.
