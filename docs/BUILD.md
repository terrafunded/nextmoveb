# Next Move B · how it is built

## What it does

The member wants a next business where one deal leaves a meaningful profit. The
engine looks for concrete niches, and for each one it builds a dossier that says
who does what, who pays and why, what is known about the money and what is still
open. An opportunity appears when its dossier is ready. There are no batches,
no quotas and no scores.

## Rules of the product

1. An opportunity is a concrete niche, tagged with a Mechanism (how the money is
   made) and an Industry. The list of mechanisms is open.
2. The member's role comes first: Who does what (You would, Your partner would,
   The client pays for, You get paid).
3. A figure says what it is and whose it is. "What you keep" carries a number
   only when the evidence is from the same role the member would hold. Otherwise
   it says "Can't say yet", with the reason, and a scenario: arithmetic with
   visible inputs and where each input comes from. A scenario is not a forecast.
4. Income once per deal is kept apart from income that recurs every year.
5. Every open question has a route: Search the web, Ask the operator, You answer,
   Commercial check. Questions that could rule the opportunity out go first,
   starting with the economics. After two nights with nothing new on the web the
   engine stops searching that question and moves it to another route.
6. For routes that are not the web, the engine prepares the contact: who, what to
   ask, a message draft and what would move it forward.
7. Anything that leans on contacts the member has not confirmed shows "To confirm".
8. The commercial check has three separate questions (economics, access,
   execution and getting paid), each with its own verdict. Then four milestones
   up to a first payment.
9. Up to five opportunities in work at a time. What is set aside keeps its reason
   and can come back.

## Where things are

| Path | What |
|---|---|
| `lib/types.ts` | Shapes of card, dossier, contact kit, commercial check, profile, rows |
| `lib/vocab.ts` | Exact interface wording |
| `lib/db.ts` | Reads and writes for the screens and the engine |
| `lib/auth.ts` | Sign-in (user name and password, access links), sessions, members |
| `lib/engine/` | Research: Anthropic client, prompts, jobs, planner. `index.ts` is its public surface |
| `lib/email/` | Resend sender, templates, what gets emailed |
| `app/(app)/actions.ts` | Everything a member can do to an opportunity |
| `app/(app)/opportunities` | The list and the dossier |
| `app/(app)/working` | Working on |
| `app/(app)/profile` | My profile |
| `app/(app)/engine` | Engine, a secondary view, plus access management for admins |
| `app/api/cron/` | `nightly` plans the night, `work` runs one or more jobs from the queue |
| `components/` | Shell, shared pills, interactive panels of the dossier |

## States

- `status`: `researching` (lead, dossier not ready) → `ready` (shown in
  Opportunities) → `working` → `set_aside`. `rejected` is a lead the engine
  dropped; it is never shown.
- `stage`: Lead → Dossier → Commercial check → In the market → Paid.

## Engine

Jobs wait in `nm_jobs` (`scout`, `dossier`, `question`, `contact_kit`). The work
route claims one at a time. Each call to the model is recorded in `nm_usage`
with its tokens, searches and cost, and research stops for the month when the
cap is reached. Sources shown in a dossier must be addresses that came back from
the web search in that same session.
