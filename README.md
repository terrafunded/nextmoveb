# Next Move B

A private research workspace. Every night an engine looks for concrete business
niches, builds a dossier for each one (who does what, what is known about the
money, what is still open) and shows it as soon as it is ready.

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind 4. Hosted on Vercel.
- Postgres on Supabase. Tables are prefixed `nm_` and are read only from the
  server with the service role (`lib/supabase.ts`). The schema is in `sql/`.
- Research runs on the Anthropic API with web search (`lib/engine/`).
- Sign-in is by user name and password (only a salted hash is stored, with a lockout after wrong tries) or by a personal access link; sessions live in the database (`lib/auth.ts`).

## Environment variables

| Name | Needed | What it is |
|---|---|---|
| `ANTHROPIC_KEY` | yes | Anthropic API key for the research engine |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Service role (or secret) key of the Supabase project |
| `CRON_SECRET` | yes | Random string. Vercel sends it to the cron routes |
| `RESEND_API_KEY` | no | Turns on email (new opportunity, contact ready, Sunday summary, sign-in links) |
| `EMAIL_FROM` | no | Sender, for example `Next Move B <updates@example.com>` |
| `SUPABASE_URL` | no | Overrides the project URL set in `lib/config.ts` |
| `APP_URL` | no | Public address used in links. Defaults to the production domain |
| `NM_MONTHLY_CAP_USD` | no | Monthly research budget. Defaults to 100 |
| `NM_MODEL` | no | Model for research. Defaults to `claude-sonnet-5-5` |

## Working on it

```bash
npm install
npm run dev
npx tsc --noEmit
npm run build
```

Next.js 16 differs from earlier versions. Read `AGENTS.md` and the guides in
`node_modules/next/dist/docs/` before changing routing, caching or server code.
