-- 0085: Buyer details for real estate partners (owner request, 29 Dec 2026). A buyer tells the partner how they plan to
-- pay, so the partner can see if Pag-IBIG, a bank, in-house or cash may fit. The owner approves this update separately.
--
-- Additive only. One new table. Nothing existing is changed or removed.
--
--   property_buyers: one row per form. The answers (name, age, income, co-borrower) are encrypted by the website before
--   they are saved, so the database and its backups hold only unreadable text. The row itself says who may open it, how
--   the buyer plans to pay, which permission the buyer gave and when, and the day it is deleted (180 days).
--   The request, its reference number and its progress stay in property_inquiries (0013), and the introduction in
--   property_referrals (0084). Only the website's server reads and writes this table.
--
-- Undo: supabase/rollback/0085_property_buyers_undo.sql. Tests (local copy only): supabase/tests/0085-database-tests.sql.

begin;

create table if not exists public.property_buyers (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null unique references public.property_inquiries(id) on delete cascade,
  partner_id uuid references auth.users(id) on delete set null,
  buyer_id uuid references auth.users(id) on delete cascade,
  property_code text check (property_code ~ '^RE-[0-9]{4,6}$'),
  payment text not null check (payment in ('4ph', 'pagibig', 'bank', 'inhouse', 'cash', 'unsure')),
  filled_by text not null check (filled_by in ('buyer', 'partner')),
  -- AES-256-GCM, base64. key_id says which key was used, as for vetting documents (0022).
  details text not null check (char_length(details) between 40 and 40000),
  key_id text not null check (char_length(key_id) between 6 and 40),
  consent_version text not null check (char_length(consent_version) between 4 and 20),
  consent_at timestamptz not null default now(),
  delete_on date not null default ((now() at time zone 'Asia/Manila')::date + 180) check (delete_on <= (created_at at time zone 'Asia/Manila')::date + 180),
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists property_buyers_partner on public.property_buyers (partner_id, created_at desc);
create index if not exists property_buyers_buyer on public.property_buyers (buyer_id) where buyer_id is not null;
create index if not exists property_buyers_delete on public.property_buyers (delete_on);

alter table public.property_buyers enable row level security;
revoke all on public.property_buyers from anon, authenticated;
grant select, insert, update, delete on public.property_buyers to service_role;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.property_buyers'::regclass;                       -- true
--   b. select count(*) from public.property_buyers;                                                          -- 0
--   c. select has_table_privilege('anon', 'public.property_buyers', 'select'),
--             has_table_privilege('authenticated', 'public.property_buyers', 'select'),
--             has_table_privilege('authenticated', 'public.property_buyers', 'insert');                        -- false, false, false
--   d. select count(*) from pg_policies where tablename = 'property_buyers';                                   -- 0
