-- Sign-in with a user name and a password. Applied 2026-12-09.
-- Only a salted scrypt hash is stored (lib/auth.ts). After a few wrong tries the
-- user name is locked for a while, longer each time.
-- A member who signs in this way may have no email yet.

alter table public.nm_members
  add column if not exists username text unique,
  add column if not exists password_hash text,
  add column if not exists failed_logins int not null default 0,
  add column if not exists locked_until timestamptz;

alter table public.nm_members alter column email drop not null;
