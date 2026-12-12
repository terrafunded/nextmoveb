-- A face for each opportunity. Applied 2026-12-12.
-- The engine gives every opportunity a short name and one photograph, so the
-- member sees the business before reading about it. Both live in "cover".

alter table public.nm_opportunities
  add column if not exists cover jsonb;

-- One more kind of job: the cover (the name, the scene and the photograph).
alter table public.nm_jobs drop constraint if exists nm_jobs_kind_check;
alter table public.nm_jobs add constraint nm_jobs_kind_check
  check (kind in ('scout', 'dossier', 'question', 'contact_kit', 'portrait', 'launch_plan', 'cover'));

-- The photographs. Anyone with the address can read one, so they also load in
-- an email. Only the service role writes. Nothing in them is private: each is a
-- generated picture of a kind of business.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nm-covers', 'nm-covers', true, 8388608, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;
