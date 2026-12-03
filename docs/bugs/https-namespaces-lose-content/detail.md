# Every item of a real feed arrived without its content or author

Resolution: [resolution.md](resolution.md)

## What we saw

On 2026-12-03 a live test parsed the O'Reilly Radar feed. All 15 items had no `contentHtml` and no authors, and the feed had no `selfUrl`. No warning said so.

## How to reproduce

Parse `http://feeds.feedburner.com/oreilly/radar/atom` with `parseFeed`, or any RSS feed that declares `https://purl.org/rss/1.0/modules/content/`.

## Measurements

| In the document | Count | In the result | Count |
|---|---|---|---|
| `content:encoded` | 15 | `contentHtml` | 0 |
| `dc:creator` | 15 | items with authors | 0 |
| `atom:link rel="self"` | 1 | `selfUrl` | 0 |

## Cause

The feed declares `content`, `dc`, and `atom` with `https` addresses. The reader matched namespace addresses exactly, so it treated all three as unknown. The made-up test feeds used the `http` form the specifications publish.
