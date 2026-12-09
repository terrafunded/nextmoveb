-- NextMove schema. Applied 2026-12-09.
-- Every table is prefixed nm_ because the database is shared with another app.
-- Access is server-only with the service role: RLS is on, there are no policies,
-- and anon / authenticated have no privileges.

create table if not exists public.nm_members (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  receives_email boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.nm_access_links (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.nm_members (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.nm_sessions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.nm_members (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.nm_profile (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.nm_profile_versions (
  id uuid primary key default gen_random_uuid(),
  summary text not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.nm_opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  mechanism text not null default '',
  industry text not null default '',
  new_mechanism boolean not null default false,
  origin text not null default 'engine' check (origin in ('engine', 'member')),
  status text not null default 'researching'
    check (status in ('researching', 'ready', 'working', 'set_aside', 'rejected')),
  stage text not null default 'lead'
    check (stage in ('lead', 'dossier', 'commercial_check', 'in_market', 'paid')),
  lead jsonb not null default '{}'::jsonb,
  card jsonb not null default '{}'::jsonb,
  dossier jsonb not null default '{}'::jsonb,
  contact_kit jsonb,
  contact_sent_at timestamptz,
  commercial_check jsonb not null default '{}'::jsonb,
  milestones jsonb not null default '[]'::jsonb,
  set_aside_reason text,
  set_aside_at timestamptz,
  new_evidence_note text,
  rejected_reason text,
  ready_at timestamptz,
  working_since timestamptz,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nm_opportunities_status_idx on public.nm_opportunities (status);

create table if not exists public.nm_questions (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.nm_opportunities (id) on delete cascade,
  position int not null default 0,
  text text not null,
  route text not null default 'web' check (route in ('web', 'operator', 'you', 'commercial')),
  could_rule_out boolean not null default false,
  status text not null default 'open' check (status in ('open', 'answered')),
  answer text,
  answer_backing text,
  answer_sources jsonb not null default '[]'::jsonb,
  answered_by text check (answered_by in ('engine', 'member')),
  answered_at timestamptz,
  web_attempts int not null default 0,
  nights_without_news int not null default 0,
  last_searched_at timestamptz,
  moved_note text,
  created_at timestamptz not null default now()
);
create index if not exists nm_questions_opportunity_idx on public.nm_questions (opportunity_id);

create table if not exists public.nm_notes (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.nm_opportunities (id) on delete cascade,
  kind text not null default 'note' check (kind in ('note', 'knowledge')),
  body text not null,
  pinned boolean not null default false,
  author_id uuid references public.nm_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nm_notes_opportunity_idx on public.nm_notes (opportunity_id);

create table if not exists public.nm_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('scout', 'dossier', 'question', 'contact_kit')),
  opportunity_id uuid references public.nm_opportunities (id) on delete cascade,
  question_id uuid references public.nm_questions (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  result jsonb,
  night date,
  created_at timestamptz not null default now()
);
create index if not exists nm_jobs_queue_idx on public.nm_jobs (status, run_after);

create table if not exists public.nm_usage (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.nm_jobs (id) on delete set null,
  kind text not null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  searches int not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  duration_ms int not null default 0,
  ok boolean not null default true,
  error text,
  night date,
  created_at timestamptz not null default now()
);
create index if not exists nm_usage_created_idx on public.nm_usage (created_at);

create table if not exists public.nm_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  opportunity_id uuid references public.nm_opportunities (id) on delete cascade,
  question_id uuid references public.nm_questions (id) on delete set null,
  title text not null default '',
  body text not null default '',
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists nm_events_created_idx on public.nm_events (created_at);

create table if not exists public.nm_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array[
    'nm_members', 'nm_access_links', 'nm_sessions', 'nm_profile', 'nm_profile_versions',
    'nm_opportunities', 'nm_questions', 'nm_notes', 'nm_jobs', 'nm_usage', 'nm_events', 'nm_settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;
