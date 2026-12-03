#!/usr/bin/env bash
# Publishes the first version of a package. Run it yourself: it signs in to npm and asks
# for your second factor. The Release workflow publishes later versions on its own.
#   scripts/first-release.sh [package-directory]
#   DRY_RUN=1 scripts/first-release.sh     # stop before touching your npm account
set -euo pipefail

die() { echo "stopped: $*" >&2; exit 1; }
confirm() { # confirm <question> <word to type>
  local answer
  read -r -p "$1 Type '$2' to continue: " answer
  [ "$answer" = "$2" ] || die "not confirmed"
}

cd "$(git rev-parse --show-toplevel)"
directory="${1:-packages/safe-fetch}"
[ -f "$directory/package.json" ] || die "no package at $directory"

git fetch --quiet origin main
[ -z "$(git status --porcelain)" ] || die "the checkout has uncommitted changes"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "run this from an up-to-date main"
node -e 'const [a,b]=process.argv[1].split(".").map(Number); process.exit(a>11||(a===11&&b>=15)?0:1)' "$(npm --version)" ||
  die "npm 11.15.0 or later is required"

name="$(node -p "require('./$directory/package.json').name")"
version="$(node -p "require('./$directory/package.json').version")"
if [ -n "$(npm view "$name@$version" version 2>/dev/null || true)" ]; then die "$name@$version is already published"; fi

pnpm install --frozen-lockfile --ignore-scripts
make ci
out="$(mktemp -d)"
node scripts/check-package.mjs --out "$out"
tarball="$out/$(printf '%s' "$name" | sed 's/^@//; s#/#-#')-$version.tgz"
[ -f "$tarball" ] || die "no checked tarball for $name@$version"
# A package asking for a version npm lacks could not be installed.
needed="$(tar -xOzf "$tarball" package/package.json |
  node -e 'const m=JSON.parse(require("fs").readFileSync(0)); for (const [n,v] of Object.entries(m.dependencies??{})) if (n.startsWith("@pubmahub/")) console.log(`${n}@${v}`)')"
for dependency in $needed; do
  [ -n "$(npm view "$dependency" version 2>/dev/null || true)" ] || die "npm does not show $dependency; publish it first"
done
echo
echo "Checked tarball: $tarball"
tar -tzf "$tarball"
if [ -n "${DRY_RUN:-}" ]; then echo "Dry run: nothing was sent to npm."; exit 0; fi

npm whoami >/dev/null 2>&1 || npm login
echo
confirm "Stage $name@$version on npm? A new name also gets a public placeholder." "$name@$version"
if ! npm stage publish "$tarball" --access public; then
  echo
  echo "Staging failed; read the error above. If npm says a new package cannot be staged,"
  echo "you can publish the same tarball directly. A published version cannot be reused:"
  echo "  npm publish \"$tarball\" --access public"
  exit 1
fi

resume() { # the version is staged now: running this script again would try to stage it twice
  echo
  echo "$1 The version stays staged, so do not run this script again. Find the full id,"
  echo "inspect the staged copy, and approve it:"
  echo "  npm stage list $name"
  echo "  npm stage download <stage-id>"
  echo "  npm stage approve <stage-id>"
  exit 1
}

npm stage list "$name" || resume "Listing failed."
read -r -p "Stage id from the list above, in full: " stage || resume "No id was read."
[ -n "$stage" ] || resume "No id was given."
(cd "$out" && npm stage download "$stage") || resume "The download failed."
echo "Inspect the downloaded copy in $out before approving."
read -r -p "Approve it and make it public? Type 'approve' to continue: " answer || answer=""
[ "$answer" = "approve" ] || resume "Not approved."
if ! npm stage approve "$stage"; then
  echo "Approval failed; read the error above. If npm's automated review has not finished,"
  echo "wait a few minutes."
  resume "Approval failed."
fi

cat <<NEXT

Published. Now, in the package's settings on npmjs.com:
  1. Add a trusted publisher: repository permpress/pubmahub, workflow release.yml,
     environment npm, allowed to run npm publish. Its first publish is expected within two days.
  2. Require two-factor authentication and disallow tokens.
Then check on GitHub that the npm environment allows deployments from main only.
NEXT
