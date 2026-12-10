-- Replay-safe ecosystem SSO v2. Additive: legacy clients remain available during migration.

create table if not exists public.ecosystem_sso_subjects (
  user_id uuid primary key references auth.users(id) on delete cascade,
  subject uuid not null unique default gen_random_uuid(),
  session_started_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ecosystem_sso_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (client_id ~ '^[a-z0-9_-]{2,40}$'),
  redirect_uri text not null check (char_length(redirect_uri) between 12 and 1000),
  nonce text not null check (char_length(nonce) between 24 and 200),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ecosystem_sso_replay (
  jti text primary key check (char_length(jti) between 16 and 200),
  client_id text not null,
  purpose text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz not null default now()
);

alter table public.ecosystem_sso_subjects enable row level security;
alter table public.ecosystem_sso_codes enable row level security;
alter table public.ecosystem_sso_replay enable row level security;
revoke all on public.ecosystem_sso_subjects from public, anon, authenticated;
revoke all on public.ecosystem_sso_codes from public, anon, authenticated;
revoke all on public.ecosystem_sso_replay from public, anon, authenticated;

create index if not exists ecosystem_sso_codes_expiry_idx on public.ecosystem_sso_codes(expires_at) where consumed_at is null;
create index if not exists ecosystem_sso_replay_expiry_idx on public.ecosystem_sso_replay(expires_at);

create or replace function public.consume_ecosystem_sso_code(target_hash text, target_client text)
returns table(user_id uuid, subject uuid, nonce text, session_started_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  target public.ecosystem_sso_codes%rowtype;
  identity public.ecosystem_sso_subjects%rowtype;
begin
  select * into target from public.ecosystem_sso_codes
  where code_hash = target_hash and client_id = target_client
  for update;
  if not found or target.consumed_at is not null or target.expires_at <= now() then
    raise exception 'authorization_code_invalid';
  end if;
  update public.ecosystem_sso_codes set consumed_at = now() where id = target.id;
  select * into identity from public.ecosystem_sso_subjects where ecosystem_sso_subjects.user_id = target.user_id;
  if not found then raise exception 'ecosystem_subject_missing'; end if;
  if identity.revoked_at is not null then raise exception 'ecosystem_session_revoked'; end if;
  return query select target.user_id, identity.subject, target.nonce, identity.session_started_at;
end;
$$;

revoke all on function public.consume_ecosystem_sso_code(text,text) from public, anon, authenticated;

comment on table public.ecosystem_sso_subjects is 'Opaque immutable ecosystem subjects; email is never the durable cross-app key.';
comment on table public.ecosystem_sso_codes is 'Hashed, short-lived, single-use, client-bound authorization codes.';


