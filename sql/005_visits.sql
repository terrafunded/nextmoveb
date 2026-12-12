-- The days each member came in. Applied 2026-12-12.
-- A session lasts weeks, so signing in says little about who comes back. This
-- keeps one row per member and day, in the workspace's time zone, with the
-- first and the last moment they were seen that day. The Report page reads it.

create table if not exists public.nm_visits (
  member_id uuid not null references public.nm_members (id) on delete cascade,
  day date not null,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (member_id, day)
);
alter table public.nm_visits enable row level security;
revoke all on table public.nm_visits from anon, authenticated;
