-- 0083: Property pilot. Approved Mapiles Realty Corporate H properties on flameph.org (step 4 of the real estate
-- review, owner GO 28 Dec 2026: Mapiles is the only real estate partner, and properties are posted on flameph.org).
-- The owner approves this database update separately.
--
-- Additive only. One new table, one counter, and two rules. Nothing existing is changed or removed.
--
--   1. property_listings: one row per property. Visitors read only properties that are live or no longer available, and
--      never the office note or who edited it. Only the website's server writes, after checking the admin's role.
--   2. A property can go live only when it has a photo, a description, a "last checked" date, a price date when a price is
--      shown, and when the broker details in settings (key 'real_estate_partner') are confirmed and not expired.
--   3. Share and earn campaigns can't point to the real estate pages: property visits never earn points.
--
-- REUSED: settings (0001), the public "media" bucket for photos, business chats (0071) for "Inquire in chat".
-- Undo: supabase/rollback/0083_property_listings_undo.sql. Tests (local copy only): supabase/tests/0083-database-tests.sql.

begin;

create sequence if not exists public.property_listing_no;
revoke all on sequence public.property_listing_no from public, anon, authenticated;
grant usage, select on sequence public.property_listing_no to service_role;

create table if not exists public.property_listings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'RE-' || lpad(nextval('public.property_listing_no')::text, 4, '0') check (code ~ '^RE-[0-9]{4,6}$'),
  title text not null check (char_length(title) between 5 and 120),
  property_type text not null check (char_length(property_type) between 2 and 60),
  offer text not null check (offer in ('lease', 'sale')),
  price numeric(14, 2) check (price > 0),
  price_on date,
  province text not null check (char_length(province) between 2 and 80),
  city text not null check (char_length(city) between 2 and 80),
  area text check (char_length(area) <= 120),
  floor_sqm numeric(12, 2) check (floor_sqm > 0),
  lot_sqm numeric(14, 2) check (lot_sqm > 0),
  description text not null default '' check (char_length(description) <= 4000),
  facts jsonb not null default '{}'::jsonb check (jsonb_typeof(facts) = 'object' and char_length(facts::text) <= 6000),
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  status text not null default 'draft' check (status in ('draft', 'live', 'closed', 'hidden')),
  checked_on date,
  admin_note text check (char_length(admin_note) <= 1000),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists property_listings_public on public.property_listings (published_at desc) where status = 'live';

alter table public.property_listings enable row level security;
drop policy if exists property_listings_public_read on public.property_listings;
create policy property_listings_public_read on public.property_listings for select to anon, authenticated using (status in ('live', 'closed'));
revoke all on public.property_listings from anon, authenticated;
-- Everything except admin_note, created_by and updated_by.
grant select (id, code, title, property_type, offer, price, price_on, province, city, area, floor_sqm, lot_sqm, description, facts, photos,
  status, checked_on, published_at, created_at, updated_at) on public.property_listings to anon, authenticated;
grant select, insert, update, delete on public.property_listings to service_role;

create or replace function public.property_listings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Manila')::date; p jsonb;
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.code := old.code; new.created_at := old.created_at; new.created_by := old.created_by; end if;
  if new.checked_on > today or new.price_on > today then raise exception 'date_in_future'; end if;
  if new.status = 'live' then
    if cardinality(new.photos) = 0 then raise exception 'needs_photo'; end if;
    if char_length(btrim(new.description)) < 20 then raise exception 'needs_description'; end if;
    if new.checked_on is null then raise exception 'needs_check'; end if;
    if new.price is not null and new.price_on is null then raise exception 'needs_price_date'; end if;
    -- Broker details are needed to put a property up. Taking one down is always possible.
    if tg_op = 'INSERT' or old.status <> 'live' then
      select value into p from public.settings where key = 'real_estate_partner';
      if p is null or coalesce(p ->> 'broker_name', '') = '' or coalesce(p ->> 'prc_no', '') = ''
         or coalesce(p ->> 'confirmed_on', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p ->> 'valid_until', '') !~ '^\d{4}-\d{2}-\d{2}$'
         or (p ->> 'valid_until')::date < today then
        raise exception 'needs_broker';
      end if;
      new.published_at := coalesce(new.published_at, now());
    end if;
  end if;
  return new;
end $$;
revoke all on function public.property_listings_guard() from public, anon, authenticated;
drop trigger if exists property_listings_guard_t on public.property_listings;
create trigger property_listings_guard_t before insert or update on public.property_listings
  for each row execute function public.property_listings_guard();

-- Points are never given for opening a property (owner's plan 3.1).
create or replace function public.share_campaigns_no_property() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.dest_url ~* '^https://(www\.)?flameph\.org/+(real-estate-for-msmes|realestateformsmes)([/?#]|$)' then raise exception 'invalid'; end if;
  return new;
end $$;
revoke all on function public.share_campaigns_no_property() from public, anon, authenticated;
drop trigger if exists share_campaigns_no_property_t on public.share_campaigns;
create trigger share_campaigns_no_property_t before insert or update of dest_url on public.share_campaigns
  for each row execute function public.share_campaigns_no_property();

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.property_listings'::regclass;                    -- true
--   b. select count(*) from public.property_listings;                                                         -- 0
--   c. select has_column_privilege('anon', 'public.property_listings', 'title', 'select'),
--             has_column_privilege('anon', 'public.property_listings', 'admin_note', 'select'),
--             has_table_privilege('authenticated', 'public.property_listings', 'insert'),
--             has_table_privilege('authenticated', 'public.property_listings', 'update');                       -- true, false, false, false
--   d. select count(*) from pg_trigger where tgname in ('property_listings_guard_t', 'share_campaigns_no_property_t'); -- 2
