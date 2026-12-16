# Next Move B

A private workspace for one decision: which business to start next. The member
has 90 days. An engine looks for concrete niches and builds a dossier for each
one; the member reacts to one at a time, the engine learns what they want from
their reasons, and the clock moves them from exploring to testing up to three
finalists to starting one.

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind 4. Hosted on Vercel.
- Postgres on Supabase. Tables are prefixed `nm_` and are read only from the
  server with the service role (`lib/supabase.ts`). The schema is in `sql/`,
  applied in order.
- Three scheduled routes (`vercel.json`): the nightly plan, the worker every
  five minutes, and the daily email at 14:00 UTC.
- Research runs on the Anthropic API with web search (`lib/engine/`).
- Visitors enter a four-digit PIN on the server. Each device gets a 12-hour session as a shared non-admin member. Personal links and existing sessions are separate. To provision access, set the member username to `shared_access` with role `member`, no email, notifications off and a salted scrypt hash from `hashPassword` in `lib/auth.ts`. Never commit the PIN or its hash. Apply SQL 007 before deploying.

## Environment variables

| Name | Needed | What it is |
|---|---|---|
| `ANTHROPIC_KEY` | yes | Anthropic API key for the research engine |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Service role (or secret) key of the Supabase project |
| `CRON_SECRET` | yes | Random string. Vercel sends it to the cron routes |
| `RESEND_API_KEY` | no | Turns on email (the daily email and the Sunday summary) |
| `EMAIL_FROM` | no | Sender, for example `Next Move B <updates@example.com>` |
| `OPENAI_API_KEY` | no | Turns on the photograph of each opportunity. Without it the cards show a colored ground |
| `OPENAI_IMAGE_MODEL` | no | Image model. Defaults to `gpt-image-2.5-flare` |
| `NM_TIMEZONE` | no | Time zone the member's days are counted in on the Report page. Defaults to `America/Los_Angeles` |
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
