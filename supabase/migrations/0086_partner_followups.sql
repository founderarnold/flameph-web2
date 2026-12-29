-- 0086: A follow-up list for real estate partners (owner's choice, 29 Dec 2026). Each approved partner sees who to
-- contact today and gets one reminder on the day. The owner approves this database update separately.
--
-- Additive only. One new table. Nothing existing is changed or removed.
--
--   partner_followups: one row per person a partner follows up. It points to a buyer who sent the buyer form (0085), or
--   to an introduction (0084), or it is a person the partner wrote down after asking them. Notes, and the name and
--   number of a person written down, are encrypted by the website before they are saved. When the buyer's details or the
--   introduction are deleted, the row goes with them. A person written down is deleted after 180 days without a change.
--   Only the website's server reads and writes this table.
--
-- Undo: supabase/rollback/0086_partner_followups_undo.sql. Tests (local copy only): supabase/tests/0086-database-tests.sql.

begin;

create table if not exists public.partner_followups (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references auth.users(id) on delete cascade,
  buyer_id uuid references public.property_buyers(id) on delete cascade,
  referral_id uuid references public.property_referrals(id) on delete cascade,
  -- AES-256-GCM, base64, as in property_buyers. Empty when there is no note.
  details text check (char_length(details) between 40 and 8000),
  key_id text check (char_length(key_id) between 6 and 40),
  -- Only for a person the partner wrote down: when the partner confirmed that the person agreed.
  agreed_at timestamptz,
  next_on date,
  done_at timestamptz,
  reminded_on date,
  delete_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(buyer_id, referral_id) <= 1),
  check ((details is null) = (key_id is null)),
  -- A person written down needs their yes, their details, and a day to be deleted.
  check (num_nonnulls(buyer_id, referral_id) = 1 or (agreed_at is not null and details is not null and delete_on is not null)),
  check (delete_on is null or delete_on <= (updated_at at time zone 'Asia/Manila')::date + 180),
  unique (partner_id, buyer_id),
  unique (partner_id, referral_id)
);
create index if not exists partner_followups_due on public.partner_followups (next_on) where done_at is null and next_on is not null;
create index if not exists partner_followups_delete on public.partner_followups (delete_on) where delete_on is not null;
create index if not exists partner_followups_buyer on public.partner_followups (buyer_id) where buyer_id is not null;
create index if not exists partner_followups_referral on public.partner_followups (referral_id) where referral_id is not null;

alter table public.partner_followups enable row level security;
revoke all on public.partner_followups from anon, authenticated;
grant select, insert, update, delete on public.partner_followups to service_role;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.partner_followups'::regclass;                     -- true
--   b. select count(*) from public.partner_followups;                                                        -- 0
--   c. select has_table_privilege('anon', 'public.partner_followups', 'select'),
--             has_table_privilege('authenticated', 'public.partner_followups', 'select'),
--             has_table_privilege('authenticated', 'public.partner_followups', 'insert');                      -- false, false, false
--   d. select count(*) from pg_policies where tablename = 'partner_followups';                                 -- 0
