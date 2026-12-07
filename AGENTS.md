<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Checking a deploy

After pushing to `main`, run `matine-live [sha]` (defaults to origin/main). It prints one line (LIVE, FAILED with the deploy URL, or TIMEOUT after 5 min) by reading `/version`, which serves the deployed commit sha. Do not grep CSS/JS bundles or use `wait-for` for this: Tailwind escaping and unicode-escaped strings give false negatives.
