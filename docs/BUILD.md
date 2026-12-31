# Next Move B · how it is built

## Daily ideas (migrations 009 to 011)

When `daily_briefs` is enabled the publication and waiting rules here
supersede the older scout and waiting-pile rules below. While exploration
is open, including before day one, the worker and planner reconcile the
actual UTC releases every five minutes. The three slots open at 09:00 UTC,
preferring one per lane. A second pass fills any gap immediately with a
different reviewed idea from any lane. Earlier
unread ideas stay on the list. Explicit pauses and the journey gates still
apply. The Engine page shows the last check, published count and reserve.
A missing delivery after noon creates one engine note for that day.

Every new brief needs a real commercial source from the current search,
a specific buyer, a deliverable, an owner role, a personal fit, a billing
unit, a risk, a plausible low-cost test and an observable stop condition.
A provider that quotes privately can qualify. A forecast, proven access,
a first sale or a particular lane is optional. Explicit limits and
exclusions, pilot conflicts, false claims and duplicate work stay out.
Compare the actual purchase and operating decision, allowing different
offers that use some of the same skills. One of the existing lookups
starts with the buyer. A documented award or request moves an idea up in
the ranking. A provider's offer can still qualify. The brief explains
why hiring an outsider might make sense with an existing team. Within a
morning's selection, compare the actual work, type of deliverable and
billing against ideas already picked. Variety can change the order, but
no idea is discarded for overlap in those features alone. This ranking
runs locally and uses no additional model or search calls.

The first search returns a qualitative observation and a proposed
`test_plan`. The page reader checks any separate `published_terms` and
the commercial reviewer checks the product, billing unit and recipient.
A buyer search can add an independently sourced `first_buyer`. A missing
or unrelated directory leaves the proposed test intact with access open.
Losing a buyer link removes the route. Losing the commercial page removes
the private brief. Historical briefs still require their original links.
A page blocking the automatic reader cannot confirm a numeric price.
The UI distinguishes a quoted service from a purchase and personal income.

With the default model, lookups and comparisons use Haiku. Commercial
review and full reports use Sonnet. The same four-query limit covers
primary searches, any replacement and buyer lookup combined. Every
request uses its model's pricing in the same monthly ledger. Review and
save each idea separately so a later failure cannot erase a good result.
A seven-day private reserve refills from below six towards
nine, within the existing monthly cap and a paced discovery allowance.
Profile and exclusion changes invalidate private drafts. Reactions affect
ranking. Saving a brief or requesting research queues a single full report
that upgrades the same opportunity in place. A rejected report keeps the
brief and explains why. A daily summary is opt-in. The second cron call is
a retry for missing mail and uses the same per-recipient idempotency key.

Migration 010 holds the existing daily share and monthly cap. When the first
18 assignments do not cover the next delivery, up to six additional attempts
may use the remaining share. The last three are for the delivery window.
Repeated worker failures stop that recovery.

Run `tests/daily.sql` and `tests/daily-signals.sql` in a disposable database
after all migrations. They simulate three mornings, a worker interruption,
an empty category, unavailable research and report expansion without
paid calls.

## What it does

The member wants to clear a yearly figure consistently, with a business that
keeps earning when they step away: no expensive equipment, no heavy debt, few
employees, remote if possible. The engine looks for concrete niches and builds
a dossier for each one that says who does what, who pays and why, the path to
the yearly goal, what the owner's week looks like and what is still open.
There are no batches, no quotas and no scores.

The member's problem is not a lack of ideas. It is deciding. So the product is
a clock of 90 days that ends with one opportunity picked and a first real step
taken on it, and everything else serves that.

## What the member sees first

Every opportunity has a face: a short name of two to four words and one
photograph of the business on an ordinary working day. The card shows the
photograph, the name, one sentence and three facts (how you get paid, what
happens if you leave for two weeks, how it sits with your rules). The
arithmetic, the hard part and the next step wait behind one line. The page is
light so the photograph carries the color; the sidebar stays dark because the
logo is drawn for a dark ground.

The engine writes the name and the scene (job `cover`), the image model makes
the photograph, and it is stored in the public bucket `nm-covers`. The scene
never promises an outcome and never shows a face looking at the camera. An
admin can ask for another picture on the Engine page.

## The 90 days

| Stage | Days | The member | The engine | To move on |
|---|---|---|---|---|
| Explore | 1 to 30 | Reacts to one opportunity at a time, from strong interest to a pass | Looks for new niches in three lanes, and keeps a few waiting | Up to 3 finalists confirmed |
| Test | to day 60 | Talks to an operator and to possible clients of each finalist | Brings no new ideas. Searches the finalists' open questions, prepares contacts | One picked |
| Start | to day 90 | Takes the first step that costs money or a commitment | Writes the first weeks of the one picked | "I am taking action" |

- The clock lives in `nm_settings` under `journey` (`lib/types.ts`, `JourneySchema`).
  `lib/journey.ts` turns it into the day, the stage and what is due. The stage
  moves when the member acts, not when the calendar says so; the calendar only
  shows whether they are late.
- The member starts the clock and says, in their words, what "taking action"
  means on day 90. That sentence is where the plan of the last stage ends.
- Day 30 is the cut that matters: a feed that never stops is a reason to keep
  looking. The member can ask for 10 more days, up to day 50. Day 90 does not move.
- Every reaction is a row in `nm_reactions`: keep, pass, finalist, chosen, note,
  answer, correction, with the reasons tapped and a line in the member's words.
- "I love this", "Interesting" and "I like part of it" save an idea for later.
  "Not for me" sets it aside. Each choice records its level in `interest` and
  leaves any previous decisions intact. A partial reaction requires a specific
  aspect or a line in the member's own words. Reservations about saved ideas
  live in `concerns`. None of these choices makes a finalist or a hard rule.
  A historical keep has no inferred level. The daily email opens the matching
  form and waits for the member to submit it.
- During exploration the pending queue comes first. The next card takes the
  previous one's place. Reviewing the last one reveals the horizon, unless
  exploration has closed. Never promise a specific number of new ideas.
  The local horizon photograph is from [Unsplash](https://unsplash.com/photos/8uXthE3xeBI)
  under the [Unsplash License](https://unsplash.com/license).
- "What we've learned about you" (`nm_settings`, `portrait`) is a short summary
  on About me. It uses the profile and the reasons behind each
  choice. Only reactions supply links for the map.
  It asks one question at a time.
  The member says "This sounds like me" or corrects it in a line, and a
  correction outranks every pattern.
- The map of threads below the review queue and saved ideas (`lib/threads.ts`,
  `components/journey/threads.tsx`) draws only what is stored. An opportunity is
  tied to a reason when the member's latest keep or pass on it carries that
  reason. A reason is tied to a line of the summary when the engine named
  it for that pattern and the member tapped it on one of the opportunities the
  pattern comes from (`signals[].reasons` and `signals[].ideas`). A link the
  engine names without a reaction behind it is not drawn. A dotted thread from
  an opportunity straight to a pattern means the pattern comes from a line the
  member wrote there, not from a tapped reason.
- "Experiments" (`nm_settings`, `pilot_experiment`) is a separate private
  pilot with an offer, a question, a conversation status, a reply and lessons.
  It does not start the clock, use an idea slot, trigger research or contact
  anyone. Edits check the last saved version before replacing observations.
  Search and review use only the title and description to avoid repeating a
  pilot. Review requires a separate verdict on overlap while a pilot exists.
- Every research session reads the reactions and the stage (`lib/engine/context.ts`).
- One email a day at most (`lib/email/daily.ts`): a card to react to, the next
  step on a finalist, or the week's actions on the one picked.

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
7. Run three independent searches when the nightly limit and the waiting
   pile allow. Explore existing advantages, natural strengths in another field
   and an unexpected opportunity with a different buyer and way to earn.
   A separate review checks the paying customer, profile, limits and viability.
   It compares the industry, revenue model, owner's week, acquisition, scale
   and competitive advantage with previous ideas. A change of sector alone
   cannot justify repeating the same work. Each new dossier shows what could
   protect its value, what technology could replace, where growth could stall
   and how the owner's work might change through year five.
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
12. Up to three finalists at a time. What is set aside keeps its reason and
    can come back.
13. The engine paces itself by the member: it stops building dossiers when
    enough opportunities are waiting for a reaction, and starts again as they
    react.
14. The administrator can list kinds of business the engine never brings on its
    own (`nm_settings`, `never_propose`). The member does not see that list, and
    a lead they type in themselves is still researched.

## Where things are

| Path | What |
|---|---|
| `lib/types.ts` | Shapes of card, dossier, contact kit, commercial check, profile, journey, portrait, launch plan, rows |
| `lib/journey.ts` | The clock: day, stage, what is due. No database, shared by screens, emails and engine |
| `lib/reacting-order.ts`, `lib/next-step.ts` | Which card comes next, and the one thing to do on a finalist |
| `lib/threads.ts`, `components/journey/threads.tsx` | The map of threads: ideas, the reasons tapped on each, and what they add up to. Built from reactions and the portrait, no table of its own |
| `lib/cover.ts`, `components/opportunity/cover.tsx` | The short name of an opportunity, and its photograph on a card, a page or a row |
| `lib/engine/images.ts` | The request to the image model |
| `lib/vocab.ts` | Exact interface wording |
| `lib/db.ts` | Reads and writes for the screens and the engine |
| `lib/auth.ts` | Shared PIN and personal access links, sessions, members |
| `lib/engine/` | Research: Anthropic client, prompts, jobs, planner. `index.ts` is its public surface |
| `lib/email/` | Resend sender, templates, the daily email, the Sunday summary |
| `app/(app)/actions.ts` | Everything a member can do to an opportunity, reactions included |
| `app/(app)/journey-actions.ts` | Starting the clock, moving between stages, the portrait |
| `app/(app)/opportunities` | Review queue, saved ideas, experiments, clock, map and dossiers |
| `app/(app)/about` | What the engine has learned, its evidence, corrections and follow-up question |
| `app/(app)/working` | Finalists |
| `app/(app)/profile` | My profile |
| `app/(app)/engine` | Engine, a secondary view, plus access management for admins |
| `app/(app)/report` | Report, for admins only: the activity log (who came in, what they kept or passed on and why, what the engine brought), the day by day table, and what the engine has to go on. No scores |
| `components/journey/how.tsx` | "How this works" on the home page: one at a time, how many arrive a night, that nothing piles up. Its numbers come from the engine's own settings |
| `app/api/cron/` | `nightly` plans the night, `work` runs one or more jobs from the queue, `daily` sends the daily email |
| `components/journey/` | The clock bar, the reaction form, the portrait, the lists of the 90 days |
| `components/` | Shell, shared pills, interactive panels of the dossier |

## States

- `status`: `researching` (lead, dossier not ready) → `ready` (shown in
  Opportunities) → `working` (a finalist) → `set_aside`. `rejected` is a lead
  the engine dropped; it is never shown.
- `kept_at`: set when the member saves an idea. A ready opportunity without
  it is still waiting for a reaction.
- `stage`: Lead → Dossier → Commercial check → In the market → Paid.

## Engine

Jobs wait in `nm_jobs` (`scout`, `dossier`, `question`, `contact_kit`,
`portrait`, `launch_plan`). The last two use no web search and go ahead of the
queue, because the member is waiting for them. The work route claims one at a time. Each call to the model is recorded in `nm_usage`
with its tokens, searches and cost, and research stops for the month when the
cap is reached. Sources shown in a dossier must be addresses that came back from
the web search in that same session.


The stored lanes remain `known`, `digital` and `contrast` for compatibility.
`digital` now explores transferable strengths. One job per UTC date, lane and
attempt protects against simultaneous manual and scheduled starts. A scout
gets up to four web searches. The review uses the returned evidence without
another web search and records its comparison on the job. If research rules
out a candidate, only that lane gets one further attempt within the same limits.
A round may finish with fewer than three ideas. A member submission or a dossier
refresh does not use a nightly place.

After a complete ordinary round with no cards, the worker can pool leftover
scout searches for one final attempt that day. All three lanes must have
finished both passes once, every accepted lead must have a rejected dossier,
and at least four of the 24 web queries must remain. The worker checks the
round again on claim. A single key per UTC date prevents duplicate recovery.
The final attempt rotates lanes, starts with buyer spending and a fresh task,
skips discovery and keeps the independent buyer, review and dossier checks.
It cannot trigger another replacement. Model usage and any resulting dossier
still count toward the monthly cap. Private rounds cannot trigger recovery.

Weekly work must differ from prior ideas. In the first two lanes a shared
sales channel and billing method can pass when both the work and the industry
are explicitly different. The unexpected lane still requires a different
industry and revenue model.

A server-queued scout with `holdForReview: true` prepares a separate private
round for the same date. It uses the normal profile, budget, search, review
and dossier validation. Drafts stay in the job queue until a separate release.
They do not create cards, questions, contacts or notifications. The review
marker follows a retry. Regular scheduled work does not request this mode.

### Independent search checks

- The first open scout asks for 24 hypotheses, eight per lane, in one
  session without web access. The selection compares work families, weekly work, sector,
  revenue, buyer and access across lanes, against prior work and the pilot.
  The first scout keeps the ordered list in its private job payload. All
  lanes and replacements for that UTC date and mode share that list.
  An interrupted generation falls back to the rotating tasks. A partial
  result keeps complete rows in their own lanes. With at least 20 usable
  possibilities it skips an expensive whole-list correction. Legacy drafts go directly
  to review. Only a supported lead can become an opportunity.
- In each full lane, four options go to the first research session. If
  needed the replacement uses two unused pairs in sequence. No session
  inherits sources from a hypothesis. Private checks are also separated by
  revision. All model usage, including discovery, counts toward the monthly
  budget. The admin queue shows counts only.
- Discovery starts with buyer spending, the number of accounts a small team
  can serve and a route from an affordable test to mature operation. Discovery
  and review use the same profile and feedback as dossiers, without inheriting
  their formatting tasks or example calculations.
- A concrete path to the buyer moves a hypothesis up, particularly in contrast.
  Vary the channel while preserving distinct weekly work. Unverified referrals
  stay in reserve. A hypothesis supplies no evidence.
- New scouts use their existing search allowance to find evidence of spending
  and a way to locate potential buyers. Half the queries initially go to
  buyers. If the first search returns no leads, one unused query can look
  for an actual offer outside the plan. The replacement's last pair can use
  remaining queries the same way. Always reserve a separate buyer lookup.
  When no pending card remains after previous decisions, the first search
  in each lane can follow real offers outside the suggested list immediately.
  A saved card does not prevent this. Only a lead with a spending source
  enters the separate buyer session.
  It has its own search results and joins by lead number. Missing or ambiguous
  references fail the check. The search provides the actual titles
  and addresses. The lead stores the budget holder, trigger, route, proposed
  test, success or stop condition and public source under first_buyer. Review
  separately checks the buyer, the route and the test. A listing alone cannot
  establish spending. A price alone cannot establish access or a sale.
- Buyer research focuses on public channels. The independent review judges
  fit, viability and access. A missing route, a malformed response and a
  stripped link are recorded separately on the scout. A malformed batch with
  no usable route can be repaired once within the original search allowance.
- The dossier checks the route again. A lost route releases the place. A new
  public route is untested until the member has tried it. The dossier shows
  the proposed test and current access status. Nothing is sent. Older leads
  and member submissions without this field keep their previous behavior.
- For these new leads the pending screen only describes the proposed work.
  The dossier starts with the assignment and buyer route, without the
  scout's spending summary or preapproved links. It has to find the sources
  again. A related fee or an add-on does not price the requested service.
- Shortlisted problems keep their buyer need and role. Billing terms follow
  the evidence. An outside offer still needs the same lane, independent
  review, buyer and dossier checks. The goal and sufficient income are
  evaluated separately. Unknown margins and capacity become questions.
  Evidence against even the sufficient income still rules out a lead.
- Each search considers different buyer problems in its lane within
  the same four-query allowance. The alternative gets its own review only if
  the first fails. At most one proceeds. The single replacement job reserves
  two queries for a fresh task when the first two lead nowhere. It stops
  after the first approval. Each session shares its search allowance across
  continuation turns.
- Search tasks rotate on a 13-day cycle. A short queue reserves a rotating
  lane. A card overtaken by a week of newer work in its lane moves ahead.
  Recent search misses guide the next attempt for up to 14 days and never
  count as a member's feedback. Planning also sees candidate titles from
  the previous three nights in the same mode, even after empty searches.
  These titles guide rotation only. The review checks exact repeats against all
  records and keeps older related work in the comparison when history grows.
  Failed engine investigations supply concrete blockers. Only member ideas,
  past cards and active investigations compete for the nearest comparison.
- Decisions in the permanent log are interpreted against current state.
  Explicit corrections and answers have a separate history window.
  A stale portrait cannot override those decisions. A new financial claim
  needs a surviving source for the same role, amount and payment unit. The
  card uses the dossier calculation. A take-home scenario must address
  deductions, and cannot rely on keeping an undecided business.
- For a server-side diagnostic only, an auditOnly scout must also be held for
  review. One isolated round per UTC date and tested revision uses the same limits, live inputs,
  and validation. Its unposted drafts and misses never affect ordinary planning
  or trigger notifications. Its actual calls still count toward monthly spend.
