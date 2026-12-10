# Next Move B · how it is built

## What it does

The member wants to clear a yearly figure consistently, with a business that
keeps earning when they step away: no expensive equipment, no heavy debt, few
employees, remote if possible. The engine looks for concrete niches and builds
a dossier for each one that says who does what, who pays and why, the path to
the yearly goal, what the owner's week looks like and what is still open. An
opportunity appears when its dossier is ready. There are no batches, no quotas
and no scores.

## Rules of the product

1. An opportunity is a concrete niche, tagged with a Mechanism (how the money is
   made) and an Industry. The list of mechanisms is open. Some pay per deal and
   some every month; neither is preferred by itself.
2. The member's role comes first: Who does what (You would, Your partner would,
   The client pays for, You get paid).
3. A figure says what it is and whose it is. "What you keep" carries a number
   only when the evidence is from the same role the member would hold. Otherwise
   it says "Can't say yet", with the reason. The path to the yearly goal is a
   scenario: arithmetic with visible inputs and where each input comes from.
   A scenario is not a forecast.
4. Income once per deal is kept apart from income that recurs.
5. Running without the owner is its own question, answered apart from "digital"
   or "remote": what keeps going if they step away for two weeks.
6. The profile separates deal-breakers from preferences. The engine drops what
   breaks a deal-breaker and says which; it shows what bends a preference. A
   limit the member has not set is never assumed: the engine asks.
7. Each round brings leads from three lanes so they contrast: what the member
   already knows without the heavy operation, new and digital, and backed by an
   asset. Reactions matter: when the same reason sets aside several
   opportunities, the platform offers to turn it into a deal-breaker.
8. Every open question has a route: Search the web, Ask the operator, You answer,
   Commercial check. Questions that could rule the opportunity out go first.
   After two nights with nothing new on the web the engine stops searching that
   question and moves it to another route.
9. For routes that are not the web, the engine prepares the contact: who, what to
   ask, a message draft and what would move it forward.
10. Anything that leans on contacts the member has not confirmed shows "To confirm".
11. The commercial check has four separate questions (economics, access,
    execution and getting paid, runs without you), each with its own verdict.
    Then four milestones up to a first payment.
12. Up to five opportunities in work at a time. What is set aside keeps its
    reason and can come back.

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
