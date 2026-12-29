-- 0087: Book a viewing (owner, 29 Dec 2026). A buyer picks a day to see a property, the marketing associate or referral
-- partner confirms, and both get a reminder. The owner approves this database update separately.
--
-- Additive only. One new table. Nothing existing is changed or removed.
--
--   property_viewings: one row per viewing asked for. The buyer picks a day and morning or afternoon; the host (the
--   partner who answers for the property) confirms with a time, offers another day, or says no. The buyer's name and
--   number and both people's notes are encrypted by the website before they are saved. A row is deleted 90 days after
--   its day. Only the website's server reads and writes this table.
--
-- Undo: supabase/rollback/0087_property_viewings_undo.sql. Tests (local copy only): supabase/tests/0087-database-tests.sql.

begin;

create table if not exists public.property_viewings (
  id uuid primary key default gen_random_uuid(),
  property_code text not null check (property_code ~ '^RE-[0-9]{4,6}$'),
  host_id uuid not null references auth.users(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  -- done: the day passed after it was confirmed. lapsed: the day passed without an agreement.
  status text not null default 'asked' check (status in ('asked', 'offered', 'confirmed', 'declined', 'cancelled', 'done', 'lapsed')),
  day date not null,
  part text not null check (part in ('morning', 'afternoon')),
  -- Manila time. Set when the host confirms or offers another day.
  at_time time check (at_time between '06:00' and '19:00'),
  ended_by text check (ended_by in ('host', 'buyer')),
  -- AES-256-GCM, base64, as in property_buyers.
  details text not null check (char_length(details) between 40 and 8000),
  key_id text not null check (char_length(key_id) between 6 and 40),
  consent_at timestamptz not null default now(),
  -- When each automatic reminder went out: waiting for an answer, the day before, the same morning.
  told_waiting_at timestamptz,
  told_before_at timestamptz,
  told_today_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (host_id <> buyer_id),
  check (status not in ('offered', 'confirmed', 'done') or at_time is not null),
  check ((status in ('declined', 'cancelled')) = (ended_by is not null))
);
-- One open viewing per buyer and property, so a double tap is saved once.
create unique index if not exists property_viewings_open on public.property_viewings (buyer_id, property_code) where status in ('asked', 'offered', 'confirmed');
create index if not exists property_viewings_host on public.property_viewings (host_id, day);
create index if not exists property_viewings_day on public.property_viewings (day);

alter table public.property_viewings enable row level security;
revoke all on public.property_viewings from anon, authenticated;
grant select, insert, update, delete on public.property_viewings to service_role;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.property_viewings'::regclass;                     -- true
--   b. select count(*) from public.property_viewings;                                                        -- 0
--   c. select has_table_privilege('anon', 'public.property_viewings', 'select'),
--             has_table_privilege('authenticated', 'public.property_viewings', 'select'),
--             has_table_privilege('authenticated', 'public.property_viewings', 'insert');                      -- false, false, false
--   d. select count(*) from pg_policies where tablename = 'property_viewings';                                 -- 0
