<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project rules

- The product spec lives in `docs/BUILD.md`. Interface wording comes from `lib/vocab.ts`; data shapes from `lib/types.ts`.
- Tables and columns are defined in the files in `sql/`, applied in order. Never write a query that names a column that is not in those files. Screens read and write through `lib/db.ts`.
- All data access is server-side with the service role (`lib/supabase.ts`). Nothing in the browser talks to the database.
- Every page and every server action starts with `requireMember()` (or `requireAdmin()`).
- The repo is public: no secrets, no personal names, no real people's data in code, comments or commit messages.
- Interface text is English, plain and short. No scores. Never " - " (hyphen with spaces) or long dashes in interface text.
- Cache Components are off (`next.config.ts`): pages render per request. `params` and `searchParams` are Promises and `cookies()` is async.
- Before a push: `npx tsc --noEmit` and `npm run build`.
