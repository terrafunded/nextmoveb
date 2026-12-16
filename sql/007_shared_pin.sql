-- The server keeps only a short-lived, keyed digest of the client address.
-- The PIN belongs to a separate non-admin member, provisioned outside Git.
create table public.nm_pin_windows (
  bucket text primary key,
  attempts int not null,
  expires_at timestamptz not null
);
alter table public.nm_pin_windows enable row level security;
revoke all on public.nm_pin_windows from public, anon, authenticated;
grant select, insert, update, delete on public.nm_pin_windows to service_role;
create index nm_pin_windows_expiry on public.nm_pin_windows(expires_at);

create function public.nm_allow_pin_attempt(p_bucket text) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  used int;
begin
  delete from public.nm_pin_windows where expires_at <= now();
  insert into public.nm_pin_windows as w (bucket, attempts, expires_at)
    values(p_bucket, 1, now() + interval '5 minutes')
    on conflict (bucket) do update set attempts = least(w.attempts + 1, 7)
    returning attempts into used;
  return used <= 6;
end;
$$;
revoke all on function public.nm_allow_pin_attempt(text) from public, anon, authenticated;
grant execute on function public.nm_allow_pin_attempt(text) to service_role;
