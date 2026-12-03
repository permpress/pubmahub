# One task entry point. `make ci` runs what CI runs, so "green locally" means "green in CI".
# CI runs `make check-docs` on every pull request, and the code targets when code, a package README,
# or SECURITY.md changes.

.PHONY: help check check-docs check-code check-package site fmt test todos doctor ci

help: ## List targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

check: check-docs check-code ## Docs and code checks

check-docs: ## Todo board, doc index, and fact-check log checks (no network, no build)
	node scripts/check-todos.mjs
	node scripts/check-doc-indexes.mjs
	node scripts/check-fact-log.mjs

check-code: ## Type-check the packages (no linter yet)
	pnpm run typecheck

check-package: ## Build and pack each package, check what ships, and try it in an empty project
	node scripts/check-package.mjs

site: ## Build the docs site into site/dist (needs `pnpm install`)
	node site/build.mjs

fmt: ## STUB: no formatter chosen yet
	@echo "fmt: not configured yet."

test: ## Repo script and package tests (needs `pnpm install`)
	node --test scripts/test/*.test.mjs
	pnpm run test:packages

todos: ## Print the todo board (derived, never committed)
	node scripts/check-todos.mjs --board

doctor: ## Check that required tools are installed
	@command -v git >/dev/null || (echo "missing: git" && exit 1)
	@command -v gh  >/dev/null || (echo "missing: gh (GitHub CLI)" && exit 1)
	@command -v node >/dev/null || (echo "missing: node (needed by scripts/)" && exit 1)
	@command -v pnpm >/dev/null || (echo "missing: pnpm" && exit 1)
	@node -e 'process.exit(process.versions.node.split(".")[0] >= 24 ? 0 : 1)' || (echo "node 24 or later is required; see .nvmrc" && exit 1)
	@echo "ok"

ci: check test check-package ## The whole fast lane locally
