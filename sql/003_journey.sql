-- The 90 days. Applied 2026-12-12.
-- The member has 90 days to pick one opportunity and start acting on it.
-- Reactions are their own words about what they see: what they keep, what they
-- pass on and why. The engine reads them to learn what the member wants.
-- The state of the clock itself lives in nm_settings (key "journey").

alter table public.nm_opportunities
  add column if not exists kept_at timestamptz,
  add column if not exists launch_plan jsonb;

create table if not exists public.nm_reactions (
  id uuid primary key default gen_random_uuid(),
  -- Null for a reaction that is not about one opportunity (an answer, a correction).
  opportunity_id uuid references public.nm_opportunities (id) on delete cascade,
  kind text not null
    check (kind in ('keep', 'pass', 'finalist', 'chosen', 'note', 'answer', 'correction')),
  reasons jsonb not null default '[]'::jsonb,
  line text not null default '',
  -- For an answer: the question it answers.
  question text,
  -- Day of the 90 it was given on. Null before the clock started.
  day int,
  member_id uuid references public.nm_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists nm_reactions_created_idx on public.nm_reactions (created_at);
create index if not exists nm_reactions_opportunity_idx on public.nm_reactions (opportunity_id);

alter table public.nm_reactions enable row level security;
revoke all on table public.nm_reactions from anon, authenticated;

-- Two more kinds of job: the portrait of what the member wants, and the launch plan.
alter table public.nm_jobs drop constraint if exists nm_jobs_kind_check;
alter table public.nm_jobs add constraint nm_jobs_kind_check
  check (kind in ('scout', 'dossier', 'question', 'contact_kit', 'portrait', 'launch_plan'));
