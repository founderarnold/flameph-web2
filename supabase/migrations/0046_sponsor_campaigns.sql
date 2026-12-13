-- Workshop Sponsors, Kiosks and Ad Placements (Phase 2 plan, 10 Dec 2026). PROPOSED: not applied to the live database.
-- Additive only: new tables, new functions and one new settings row. No existing table, column, rule or row is changed.
-- Take a backup before applying. Undo: supabase/rollback/0046_sponsor_campaigns_undo.sql.
-- Tests (local copy only): supabase/tests/0046-database-tests.sql.
--
-- REUSED, not rebuilt:
--   * Attendee pilot = 0045 (workshop_interest, workshop_counts, events + event_registrations seats and waitlist) and its
--     switch settings.workshop_pilot.enabled. This file adds nothing for attendees.
--   * Localities = ph_cities / ph_provinces / ph_regions (PSGC codes). NCR has no province: matching works by city or region.
--   * Roles = existing admin / super_admin (final approval) and chapter_leader (own chapter's cities, via workshop_covers()
--     and my_chapter_ids() from 0045). No new role.
--   * Sponsors and advertisers = existing businesses rows. Ad cards show only the fields that are already public on a
--     published directory listing (name, slug, city, province, sector, logo / cover / photos). Never contacts.
--   * Events = existing events table. Kiosks belong to an event.
--
-- NEW:
--   1. settings row sponsor_pilot: every switch OFF (sponsor onboarding, kiosks, campaigns, reports, public feed, and one
--      switch per ad placement). The database checks the switches too, so a switch left off cannot be bypassed.
--   2. sponsor_applications (+ sponsor_status_history, append-only): Applied -> Under review -> Offer sent -> Confirmed ->
--      Delivered, or Declined / Cancelled / Withdrawn. Applying is free and holds no kiosk or ad slot.
--   3. sponsor_offers: the exact contribution, placements, dates and terms; the sponsor accepts one exact version.
--   4. event_kiosks: venue-approved booths per event; given out only on confirmation, one at a time (cannot double book).
--   5. ad_campaigns + ad_campaign_placements: one system, two labels (Workshop Sponsor, Advertisement). Paid ads can never
--      carry sponsor status (enforced by a check rule).
--   6. ad_metrics_daily (views, clicks, kiosk QR scans per campaign, placement and day) + ad_metric_seen (short-lived
--      duplicate guard, no IP, no user id). Numbers only.
--   7. Functions: members (apply, withdraw, accept offer, save / submit campaign, own report), coordinators (list in
--      scope, move status, send offer, kiosks), admins (confirm + give kiosk, approve / pause campaigns), the public
--      (approved cards for one placement, sponsor numbers for one event), the server only (record a view / click / scan).

-- ---------------------------------------------------------------------------
-- 1. Switches. Public row (only true / false and numbers, no secrets); only admins change it (settings_admin rule).
-- ---------------------------------------------------------------------------
insert into public.settings (key, value, is_public)
values ('sponsor_pilot', jsonb_build_object(
  'version', 1,
  'sponsor_onboarding', false,   -- Sponsor an Event: apply for an event, or "notify me when an event opens in my area"
  'kiosks', false,               -- coordinators add venue-approved kiosks to events
  'campaigns', false,            -- sponsors / advertisers build ad cards from their public listing
  'reports', false,              -- sponsors / advertisers see their own views, clicks and scans
  'public_feed', false,          -- approved cards offered to other FLAME PH sites as a read-only feed (later step)
  'placements', jsonb_build_object(
    'home_sponsor_spotlight', false,  -- homepage, one slot below the FLAME PH Spotlight
    'event_meet_sponsors', false,     -- event detail, "Meet the Sponsors" after details and the register button
    'events_list_block', false,       -- below the events list on /workshops and /expos-summits
    'chapter_locality', false,        -- chapter / locality pages
    'directory_slot', false)),        -- labelled slot outside organic directory results (only if approved later)
  true)
on conflict (key) do nothing;

create or replace function public.sponsor_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('version', 1, 'sponsor_onboarding', false, 'kiosks', false, 'campaigns', false,
           'reports', false, 'public_feed', false, 'placements', '{}'::jsonb)
         || coalesce((select s.value from public.settings s where s.key = 'sponsor_pilot'), '{}'::jsonb);
$$;
revoke all on function public.sponsor_settings() from public;
grant execute on function public.sponsor_settings() to anon, authenticated, service_role;

-- One switch by name ('campaigns') or one placement ('placements.home_sponsor_spotlight'). Anything unknown = off.
create or replace function public.sponsor_flag(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case when p_name like 'placements.%'
                       then (public.sponsor_settings()->'placements'->>substr(p_name, 12))::boolean
                       else (public.sponsor_settings()->>p_name)::boolean end, false);
$$;
revoke all on function public.sponsor_flag(text) from public;
grant execute on function public.sponsor_flag(text) to anon, authenticated, service_role;

-- The placements this release knows. Adding one later = widen this list in a new migration (forward compatible).
create or replace function public.ad_placement_keys() returns text[]
language sql immutable as $$
  select array['home_sponsor_spotlight', 'event_meet_sponsors', 'events_list_block', 'chapter_locality', 'directory_slot', 'kiosk_qr'];
$$;

-- A business shown on the public directory: the same rule as src/lib/public-business.ts and the businesses_public rule.
create or replace function public.business_is_public(p_business uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses b join public.profiles p on p.id = b.owner_id
                 where b.id = p_business and b.published and b.publication_status = 'published'
                   and b.lifecycle_status = 'approved' and b.risk_level = 'low' and p.status = 'active');
$$;
revoke all on function public.business_is_public(uuid) from public, anon, authenticated;
grant execute on function public.business_is_public(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Sponsor applications. Nobody writes these tables directly; every change goes through the functions below.
-- ---------------------------------------------------------------------------
create table if not exists public.sponsor_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('event', 'area')),
  event_id uuid references public.events(id) on delete set null,
  city_code text references public.ph_cities(code),
  tier text not null check (tier in ('community', 'kiosk_demo', 'featured')),
  contribution text not null check (contribution in ('cash', 'in_kind', 'both')),
  contribution_note text check (char_length(contribution_note) <= 1000),
  promo_item text check (char_length(promo_item) <= 200),
  promo_url text check (promo_url is null or (promo_url ~ '^https://' and char_length(promo_url) <= 500)),
  needs_booth boolean not null default false,
  needs_sampling boolean not null default false,
  needs_selling boolean not null default false,
  needs_power boolean not null default false,
  -- Private. Only the applicant, coordinators in scope and admins ever see these, never a public card or report.
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  contact_phone text check (char_length(contact_phone) <= 40),
  contact_email text check (char_length(contact_email) <= 200),
  status text not null default 'applied'
    check (status in ('applied', 'under_review', 'offer_sent', 'confirmed', 'delivered', 'declined', 'cancelled', 'withdrawn')),
  request_key uuid not null,             -- sent by the form; a retry or double press returns the same application
  reviewed_by uuid references auth.users(id) on delete set null,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'event' and event_id is not null) or (kind = 'area' and city_code is not null and event_id is null)),
  unique (applicant_id, request_key)
);
-- One open application per business and event, and per business and area.
create unique index if not exists sponsor_applications_one_event on public.sponsor_applications (business_id, event_id)
  where kind = 'event' and status not in ('declined', 'cancelled', 'withdrawn');
create unique index if not exists sponsor_applications_one_area on public.sponsor_applications (business_id, city_code)
  where kind = 'area' and status not in ('declined', 'cancelled', 'withdrawn');
create index if not exists sponsor_applications_event on public.sponsor_applications (event_id, status);
create index if not exists sponsor_applications_city on public.sponsor_applications (city_code, status);
create index if not exists sponsor_applications_applicant on public.sponsor_applications (applicant_id, created_at desc);
alter table public.sponsor_applications enable row level security;
revoke all on public.sponsor_applications from anon, authenticated;
grant select on public.sponsor_applications to authenticated;
drop policy if exists sponsor_applications_own on public.sponsor_applications;
create policy sponsor_applications_own on public.sponsor_applications for select to authenticated using (applicant_id = auth.uid());

-- Every status change, append-only (nobody can edit or delete it, not even admins through the app).
create table if not exists public.sponsor_status_history (
  id bigserial primary key,
  application_id uuid not null references public.sponsor_applications(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_id uuid references auth.users(id) on delete set null,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists sponsor_status_history_app on public.sponsor_status_history (application_id, created_at);
alter table public.sponsor_status_history enable row level security;
revoke all on public.sponsor_status_history from anon, authenticated;

-- Who may act on an application: admins; a chapter leader whose chapter covers the event's city (or owns the event), or
-- the area's city.
create or replace function public.sponsor_covers(p_app uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.sponsor_applications a left join public.events e on e.id = a.event_id
    where a.id = p_app and (
      (a.kind = 'area' and public.workshop_covers(a.city_code))
      or (a.kind = 'event' and ((e.city_code is not null and public.workshop_covers(e.city_code))
                                or e.chapter_id in (select public.my_chapter_ids())))));
$$;
revoke all on function public.sponsor_covers(uuid) from public, anon;
grant execute on function public.sponsor_covers(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Offers. Each offer is a numbered version; the sponsor accepts one exact version (its fingerprint is stored).
-- ---------------------------------------------------------------------------
create table if not exists public.sponsor_offers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.sponsor_applications(id) on delete cascade,
  version int not null check (version >= 1),
  tier text not null check (tier in ('community', 'kiosk_demo', 'featured')),
  cash_centavos bigint check (cash_centavos is null or cash_centavos >= 0),
  in_kind_terms text check (char_length(in_kind_terms) <= 2000),
  -- Exact deliverables: [{"placement":"event_meet_sponsors","starts":"2027-01-10","ends":"2027-01-31"}, {"channel":"facebook","what":"1 post"}]
  deliverables jsonb not null default '[]'::jsonb check (jsonb_typeof(deliverables) = 'array'),
  kiosk_included boolean not null default false,
  reschedule_terms text not null check (char_length(reschedule_terms) between 5 and 2000),
  cancellation_terms text not null check (char_length(cancellation_terms) between 5 and 2000),
  terms_hash text not null,               -- md5 of the exact offer text, filled by sponsor_send_offer
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  expires_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  declined_at timestamptz,
  withdrawn_at timestamptz,
  unique (application_id, version)
);
-- Only one open offer at a time per application.
create unique index if not exists sponsor_offers_one_open on public.sponsor_offers (application_id)
  where accepted_at is null and declined_at is null and withdrawn_at is null;
alter table public.sponsor_offers enable row level security;
revoke all on public.sponsor_offers from anon, authenticated;
grant select on public.sponsor_offers to authenticated;
drop policy if exists sponsor_offers_own on public.sponsor_offers;
create policy sponsor_offers_own on public.sponsor_offers for select to authenticated using (
  exists (select 1 from public.sponsor_applications a where a.id = application_id and a.applicant_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. Kiosks: venue-approved booths for one event. Given to one confirmed sponsor at a time.
-- ---------------------------------------------------------------------------
create table if not exists public.event_kiosks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),     -- "Booth 3"
  venue_approved boolean not null default false,
  allows_sampling boolean not null default false,
  allows_selling boolean not null default false,
  has_power boolean not null default false,
  map_url text check (map_url is null or (map_url ~ '^https://' and char_length(map_url) <= 500)),
  application_id uuid references public.sponsor_applications(id) on delete set null,
  allocated_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, label)
);
create unique index if not exists event_kiosks_one_per_sponsor on public.event_kiosks (application_id) where application_id is not null;
create index if not exists event_kiosks_free on public.event_kiosks (event_id) where application_id is null and venue_approved;
alter table public.event_kiosks enable row level security;
revoke all on public.event_kiosks from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Campaigns and placements. One system, two labels. Cards use the business's public listing.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('workshop_sponsor', 'paid_ad')),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid references public.sponsor_applications(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  headline text not null check (char_length(headline) between 3 and 60),
  body text check (char_length(body) <= 140),
  cta text not null check (char_length(cta) between 2 and 24),
  destination_url text not null check (destination_url ~ '^https://' and char_length(destination_url) <= 500),
  image_url text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500)),
  image_alt text check (char_length(image_alt) <= 160),
  package text check (package is null or package ~ '^[a-z0-9_-]{2,40}$'),
  rotation_weight int not null default 1 check (rotation_weight between 1 and 10),
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'paused', 'ended', 'rejected')),
  review_note text check (char_length(review_note) <= 1000),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  request_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Paid ads never carry sponsor status; a Workshop Sponsor card always comes from a sponsor application.
  check ((kind = 'paid_ad' and application_id is null) or (kind = 'workshop_sponsor' and application_id is not null)),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (status <> 'rejected' or review_note is not null),
  unique (owner_id, request_key)
);
create index if not exists ad_campaigns_serving on public.ad_campaigns (status, starts_at, ends_at);
create index if not exists ad_campaigns_business on public.ad_campaigns (business_id);
create index if not exists ad_campaigns_owner on public.ad_campaigns (owner_id, created_at desc);
alter table public.ad_campaigns enable row level security;
revoke all on public.ad_campaigns from anon, authenticated;
grant select on public.ad_campaigns to authenticated;
drop policy if exists ad_campaigns_own on public.ad_campaigns;
create policy ad_campaigns_own on public.ad_campaigns for select to authenticated using (owner_id = auth.uid());

-- Where a campaign may show. A blank city / province / region / category / event means "any".
create table if not exists public.ad_campaign_placements (
  id bigserial primary key,
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  placement text not null check (placement = any (public.ad_placement_keys())),
  region_code text references public.ph_regions(code),
  province_code text,
  city_code text references public.ph_cities(code),
  category text check (category is null or char_length(category) <= 80),
  event_id uuid references public.events(id) on delete cascade
);
create unique index if not exists ad_campaign_placements_unique on public.ad_campaign_placements
  (campaign_id, placement, coalesce(region_code, ''), coalesce(province_code, ''), coalesce(city_code, ''),
   coalesce(category, ''), coalesce(event_id::text, ''));
create index if not exists ad_campaign_placements_match on public.ad_campaign_placements (placement, city_code, event_id);
alter table public.ad_campaign_placements enable row level security;
revoke all on public.ad_campaign_placements from anon, authenticated;
grant select on public.ad_campaign_placements to authenticated;
drop policy if exists ad_campaign_placements_own on public.ad_campaign_placements;
create policy ad_campaign_placements_own on public.ad_campaign_placements for select to authenticated using (
  exists (select 1 from public.ad_campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. Numbers only. One row per campaign, placement and day (Manila date). No person, IP or device is stored.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_metrics_daily (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  placement text not null check (placement = any (public.ad_placement_keys())),
  day date not null,
  views int not null default 0 check (views >= 0),
  clicks int not null default 0 check (clicks >= 0),
  qr_scans int not null default 0 check (qr_scans >= 0),
  primary key (campaign_id, placement, day)
);
alter table public.ad_metrics_daily enable row level security;
revoke all on public.ad_metrics_daily from anon, authenticated;

-- Duplicate guard: the server sends a one-way fingerprint (for example a hash of a random browser token, campaign,
-- placement, kind and day). The same fingerprint counts once. Rows older than 2 days are removed by ad_metric_purge().
create table if not exists public.ad_metric_seen (
  fingerprint text primary key check (char_length(fingerprint) between 16 and 128),
  seen_on date not null
);
create index if not exists ad_metric_seen_day on public.ad_metric_seen (seen_on);
alter table public.ad_metric_seen enable row level security;
revoke all on public.ad_metric_seen from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7a. Member functions (sponsors and advertisers)
-- ---------------------------------------------------------------------------
create or replace function public.sponsor_log(p_app uuid, p_from text, p_to text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into public.sponsor_status_history (application_id, from_status, to_status, actor_id, note)
  values (p_app, p_from, p_to, auth.uid(), p_note);
$$;
revoke all on function public.sponsor_log(uuid, text, text, text) from public, anon, authenticated;

-- Apply to sponsor one event (p_event) or ask to hear about events in one area (p_city). Free; holds nothing.
-- The same request_key returns the same application (safe to retry).
create or replace function public.sponsor_apply(p_request uuid, p_business uuid, p_tier text, p_contribution text,
  p_contact_name text, p_event uuid default null, p_city text default null, p_contribution_note text default null,
  p_promo_item text default null, p_promo_url text default null, p_needs_booth boolean default false,
  p_needs_sampling boolean default false, p_needs_selling boolean default false, p_needs_power boolean default false,
  p_contact_phone text default null, p_contact_email text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); existing uuid; app uuid; ev record; region text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.sponsor_flag('sponsor_onboarding') then raise exception 'sponsor_off'; end if;
  if p_request is null then raise exception 'bad_input'; end if;
  select id into existing from public.sponsor_applications where applicant_id = me and request_key = p_request;
  if existing is not null then return existing; end if;
  if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
  if not exists (select 1 from public.businesses b where b.id = p_business and b.owner_id = me) then raise exception 'not_your_business'; end if;
  if (p_event is null) = (p_city is null) then raise exception 'bad_input'; end if;
  if p_event is not null then
    select e.id, e.status, e.published, e.starts_at into ev from public.events e where e.id = p_event;
    if ev.id is null or not ev.published or ev.status <> 'scheduled' or ev.starts_at < now() then raise exception 'event_closed'; end if;
  else
    select c.region_code into region from public.ph_cities c where c.code = p_city;
    if region is null or not (public.workshop_settings()->'regions') ? region then raise exception 'outside_pilot'; end if;
  end if;
  if p_promo_url is not null and p_promo_url !~ '^https://' then raise exception 'bad_url'; end if;
  insert into public.sponsor_applications (applicant_id, business_id, kind, event_id, city_code, tier, contribution,
    contribution_note, promo_item, promo_url, needs_booth, needs_sampling, needs_selling, needs_power,
    contact_name, contact_phone, contact_email, request_key)
  values (me, p_business, case when p_event is null then 'area' else 'event' end, p_event, p_city, p_tier, p_contribution,
    nullif(btrim(coalesce(p_contribution_note, '')), ''), nullif(btrim(coalesce(p_promo_item, '')), ''), p_promo_url,
    coalesce(p_needs_booth, false), coalesce(p_needs_sampling, false), coalesce(p_needs_selling, false), coalesce(p_needs_power, false),
    btrim(p_contact_name), nullif(btrim(coalesce(p_contact_phone, '')), ''), nullif(btrim(coalesce(p_contact_email, '')), ''), p_request)
  returning id into app;
  perform public.sponsor_log(app, null, 'applied', null);
  return app;
exception when unique_violation then
  select id into existing from public.sponsor_applications where applicant_id = me and request_key = p_request;
  if existing is not null then return existing; end if;
  raise exception 'already_applied';
end $$;
revoke all on function public.sponsor_apply(uuid, uuid, text, text, text, uuid, text, text, text, text, boolean, boolean, boolean, boolean, text, text) from public, anon;
grant execute on function public.sponsor_apply(uuid, uuid, text, text, text, uuid, text, text, text, text, boolean, boolean, boolean, boolean, text, text) to authenticated;

create or replace function public.sponsor_withdraw(p_app uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from public.sponsor_applications where id = p_app and applicant_id = auth.uid() for update;
  if a.id is null then raise exception 'not_allowed'; end if;
  if a.status not in ('applied', 'under_review', 'offer_sent') then raise exception 'bad_status'; end if;
  update public.sponsor_applications set status = 'withdrawn', updated_at = now() where id = p_app;
  update public.sponsor_offers set withdrawn_at = now() where application_id = p_app and accepted_at is null and declined_at is null and withdrawn_at is null;
  perform public.sponsor_log(p_app, a.status, 'withdrawn', null);
end $$;
revoke all on function public.sponsor_withdraw(uuid) from public, anon;
grant execute on function public.sponsor_withdraw(uuid) to authenticated;

-- The sponsor accepts (or declines) the exact offer they saw: the fingerprint must match the stored one.
create or replace function public.sponsor_answer_offer(p_offer uuid, p_terms_hash text, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  select o2.*, a.applicant_id, a.status as app_status into o from public.sponsor_offers o2
  join public.sponsor_applications a on a.id = o2.application_id where o2.id = p_offer for update of o2;
  if o.id is null or o.applicant_id is distinct from auth.uid() then raise exception 'not_allowed'; end if;
  if o.accepted_at is not null or o.declined_at is not null or o.withdrawn_at is not null or o.app_status <> 'offer_sent' then raise exception 'offer_closed'; end if;
  if o.expires_at is not null and o.expires_at < now() then raise exception 'offer_expired'; end if;
  if p_accept then
    if p_terms_hash is distinct from o.terms_hash then raise exception 'offer_changed'; end if;
    update public.sponsor_offers set accepted_at = now(), accepted_by = auth.uid() where id = p_offer;
    perform public.sponsor_log(o.application_id, 'offer_sent', 'offer_sent', 'sponsor accepted offer v' || o.version);
  else
    update public.sponsor_offers set declined_at = now() where id = p_offer;
    update public.sponsor_applications set status = 'under_review', updated_at = now() where id = o.application_id;
    perform public.sponsor_log(o.application_id, 'offer_sent', 'under_review', 'sponsor declined offer v' || o.version);
  end if;
end $$;
revoke all on function public.sponsor_answer_offer(uuid, text, boolean) from public, anon;
grant execute on function public.sponsor_answer_offer(uuid, text, boolean) to authenticated;

-- Save a campaign draft (new when p_campaign is null). Owner of the business only. Saving again returns it to draft.
create or replace function public.ad_campaign_save(p_request uuid, p_business uuid, p_kind text, p_headline text, p_cta text,
  p_destination text, p_campaign uuid default null, p_body text default null, p_image text default null,
  p_image_alt text default null, p_application uuid default null, p_starts timestamptz default null,
  p_ends timestamptz default null, p_placements jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cid uuid; ev uuid; pl jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.sponsor_flag('campaigns') then raise exception 'campaigns_off'; end if;
  if not exists (select 1 from public.businesses b where b.id = p_business and b.owner_id = me) then raise exception 'not_your_business'; end if;
  if p_kind = 'workshop_sponsor' then
    select a.event_id into ev from public.sponsor_applications a
    where a.id = p_application and a.applicant_id = me and a.business_id = p_business and a.status in ('confirmed', 'delivered');
    if not found then raise exception 'not_a_confirmed_sponsor'; end if;
  elsif p_kind = 'paid_ad' then
    p_application := null;
  else raise exception 'bad_input'; end if;
  if jsonb_typeof(p_placements) <> 'array' or jsonb_array_length(p_placements) > 20 then raise exception 'bad_input'; end if;
  if p_campaign is null then
    select id into cid from public.ad_campaigns where owner_id = me and request_key = p_request;
    if cid is not null then return cid; end if;
    insert into public.ad_campaigns (kind, business_id, owner_id, application_id, event_id, headline, body, cta, destination_url,
      image_url, image_alt, starts_at, ends_at, request_key)
    values (p_kind, p_business, me, p_application, ev, btrim(p_headline), nullif(btrim(coalesce(p_body, '')), ''), btrim(p_cta),
      p_destination, p_image, p_image_alt, p_starts, p_ends, coalesce(p_request, gen_random_uuid()))
    returning id into cid;
  else
    update public.ad_campaigns set kind = p_kind, business_id = p_business, application_id = p_application, event_id = ev,
      headline = btrim(p_headline), body = nullif(btrim(coalesce(p_body, '')), ''), cta = btrim(p_cta), destination_url = p_destination,
      image_url = p_image, image_alt = p_image_alt, starts_at = p_starts, ends_at = p_ends, status = 'draft',
      approved_by = null, approved_at = null, updated_at = now()
    where id = p_campaign and owner_id = me and status <> 'ended'
    returning id into cid;
    if cid is null then raise exception 'not_allowed'; end if;
    delete from public.ad_campaign_placements where campaign_id = cid;
  end if;
  for pl in select * from jsonb_array_elements(p_placements) loop
    insert into public.ad_campaign_placements (campaign_id, placement, region_code, province_code, city_code, category, event_id)
    values (cid, pl->>'placement', pl->>'region_code', pl->>'province_code', pl->>'city_code', pl->>'category',
            case when p_kind = 'workshop_sponsor' and pl->>'placement' = 'event_meet_sponsors' then ev else (pl->>'event_id')::uuid end)
    on conflict do nothing;
  end loop;
  return cid;
end $$;
revoke all on function public.ad_campaign_save(uuid, uuid, text, text, text, text, uuid, text, text, text, uuid, timestamptz, timestamptz, jsonb) from public, anon;
grant execute on function public.ad_campaign_save(uuid, uuid, text, text, text, text, uuid, text, text, text, uuid, timestamptz, timestamptz, jsonb) to authenticated;

create or replace function public.ad_campaign_submit(p_campaign uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ad_campaigns set status = 'submitted', updated_at = now()
  where id = p_campaign and owner_id = auth.uid() and status in ('draft', 'rejected');
  if not found then raise exception 'not_allowed'; end if;
end $$;
revoke all on function public.ad_campaign_submit(uuid) from public, anon;
grant execute on function public.ad_campaign_submit(uuid) to authenticated;

-- An owner may pause their own campaign at any time.
create or replace function public.ad_campaign_pause(p_campaign uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ad_campaigns set status = 'paused', updated_at = now()
  where id = p_campaign and status = 'approved' and (owner_id = auth.uid() or public.is_admin());
  if not found then raise exception 'not_allowed'; end if;
end $$;
revoke all on function public.ad_campaign_pause(uuid) from public, anon;
grant execute on function public.ad_campaign_pause(uuid) to authenticated;

-- The owner's (or an admin's) daily numbers for one campaign. Numbers only.
create or replace function public.ad_campaign_report(p_campaign uuid)
returns table (placement text, day date, views int, clicks int, qr_scans int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    if not public.sponsor_flag('reports') then raise exception 'reports_off'; end if;
    if not exists (select 1 from public.ad_campaigns c where c.id = p_campaign and c.owner_id = auth.uid()) then raise exception 'not_allowed'; end if;
  end if;
  return query select m.placement, m.day, m.views, m.clicks, m.qr_scans from public.ad_metrics_daily m
  where m.campaign_id = p_campaign order by m.day desc, m.placement limit 1000;
end $$;
revoke all on function public.ad_campaign_report(uuid) from public, anon;
grant execute on function public.ad_campaign_report(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7b. Coordinator and admin functions
-- ---------------------------------------------------------------------------
-- Applications in my scope (admins: all; chapter leaders: their cities / chapter events). Includes contacts, which
-- only these people see.
create or replace function public.sponsor_queue(p_status text default null)
returns table (id uuid, kind text, status text, tier text, contribution text, business_id uuid, business_name text,
  event_id uuid, event_title text, city_code text, needs_booth boolean, needs_sampling boolean, needs_selling boolean,
  needs_power boolean, promo_item text, promo_url text, contribution_note text, contact_name text, contact_phone text,
  contact_email text, created_at timestamptz, kiosk_label text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(array['super_admin','admin','chapter_leader']) then raise exception 'not_allowed'; end if;
  return query
  select a.id, a.kind, a.status, a.tier, a.contribution, a.business_id, b.name, a.event_id, e.title,
    coalesce(a.city_code, e.city_code), a.needs_booth, a.needs_sampling, a.needs_selling, a.needs_power, a.promo_item,
    a.promo_url, a.contribution_note, a.contact_name, a.contact_phone, a.contact_email, a.created_at, k.label
  from public.sponsor_applications a join public.businesses b on b.id = a.business_id
  left join public.events e on e.id = a.event_id
  left join public.event_kiosks k on k.application_id = a.id
  where (p_status is null or a.status = p_status) and public.sponsor_covers(a.id)
  order by a.created_at desc limit 500;
end $$;
revoke all on function public.sponsor_queue(text) from public, anon;
grant execute on function public.sponsor_queue(text) to authenticated;

-- Move an application along. Coordinators: applied -> under_review, -> declined, delivered. Confirm is admin only
-- (final team approval, see sponsor_confirm). Cancel: admins.
create or replace function public.sponsor_set_status(p_app uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if auth.uid() is null or not public.sponsor_covers(p_app) then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if not ((a.status = 'applied' and p_status in ('under_review', 'declined'))
       or (a.status = 'under_review' and p_status = 'declined')
       or (a.status = 'confirmed' and p_status = 'delivered')
       or (p_status = 'cancelled' and a.status in ('under_review', 'offer_sent', 'confirmed') and public.is_admin())) then
    raise exception 'bad_status';
  end if;
  update public.sponsor_applications set status = p_status, reviewed_by = auth.uid(), updated_at = now() where id = p_app;
  if p_status in ('declined', 'cancelled') then
    update public.sponsor_offers set withdrawn_at = now() where application_id = p_app and accepted_at is null and declined_at is null and withdrawn_at is null;
    update public.event_kiosks set application_id = null, allocated_at = null where application_id = p_app;
    update public.ad_campaigns set status = 'paused', updated_at = now() where application_id = p_app and status = 'approved';
  end if;
  perform public.sponsor_log(p_app, a.status, p_status, p_note);
end $$;
revoke all on function public.sponsor_set_status(uuid, text, text) from public, anon;
grant execute on function public.sponsor_set_status(uuid, text, text) to authenticated;

-- Send an offer (a new version replaces any open one). Returns the offer id.
create or replace function public.sponsor_send_offer(p_app uuid, p_tier text, p_reschedule_terms text, p_cancellation_terms text,
  p_cash_centavos bigint default null, p_in_kind_terms text default null, p_deliverables jsonb default '[]'::jsonb,
  p_kiosk boolean default false, p_expires timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a record; v int; oid uuid;
begin
  if auth.uid() is null or not public.sponsor_covers(p_app) then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if a.status not in ('under_review', 'offer_sent') then raise exception 'bad_status'; end if;
  if p_cash_centavos is null and nullif(btrim(coalesce(p_in_kind_terms, '')), '') is null then raise exception 'bad_input'; end if;
  update public.sponsor_offers set withdrawn_at = now() where application_id = p_app and accepted_at is null and declined_at is null and withdrawn_at is null;
  select coalesce(max(version), 0) + 1 into v from public.sponsor_offers where application_id = p_app;
  insert into public.sponsor_offers (application_id, version, tier, cash_centavos, in_kind_terms, deliverables, kiosk_included,
    reschedule_terms, cancellation_terms, terms_hash, sent_by, expires_at)
  values (p_app, v, p_tier, p_cash_centavos, p_in_kind_terms, coalesce(p_deliverables, '[]'::jsonb), coalesce(p_kiosk, false),
    p_reschedule_terms, p_cancellation_terms,
    md5(concat_ws('|', v, p_tier, p_cash_centavos, p_in_kind_terms, coalesce(p_deliverables, '[]'::jsonb)::text, coalesce(p_kiosk, false),
                  p_reschedule_terms, p_cancellation_terms)),
    auth.uid(), p_expires)
  returning id into oid;
  update public.sponsor_applications set status = 'offer_sent', reviewed_by = auth.uid(), updated_at = now() where id = p_app;
  perform public.sponsor_log(p_app, a.status, 'offer_sent', 'offer v' || v);
  return oid;
end $$;
revoke all on function public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.sponsor_send_offer(uuid, text, text, text, bigint, text, jsonb, boolean, timestamptz) to authenticated;

-- Coordinators add venue-approved kiosks to an event they cover.
create or replace function public.event_kiosk_add(p_event uuid, p_label text, p_venue_approved boolean, p_sampling boolean default false,
  p_selling boolean default false, p_power boolean default false, p_map_url text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare e record; kid uuid;
begin
  if not public.sponsor_flag('kiosks') then raise exception 'kiosks_off'; end if;
  select * into e from public.events where id = p_event;
  if auth.uid() is null or e.id is null or not (public.is_admin() or (e.city_code is not null and public.workshop_covers(e.city_code))
     or e.chapter_id in (select public.my_chapter_ids())) then raise exception 'not_allowed'; end if;
  insert into public.event_kiosks (event_id, label, venue_approved, allows_sampling, allows_selling, has_power, map_url, created_by)
  values (p_event, btrim(p_label), coalesce(p_venue_approved, false), coalesce(p_sampling, false), coalesce(p_selling, false),
          coalesce(p_power, false), p_map_url, auth.uid())
  on conflict (event_id, label) do update set venue_approved = excluded.venue_approved, allows_sampling = excluded.allows_sampling,
    allows_selling = excluded.allows_selling, has_power = excluded.has_power, map_url = excluded.map_url
  returning id into kid;
  return kid;
end $$;
revoke all on function public.event_kiosk_add(uuid, text, boolean, boolean, boolean, boolean, text) from public, anon;
grant execute on function public.event_kiosk_add(uuid, text, boolean, boolean, boolean, boolean, text) to authenticated;

-- Final team approval (admins): the sponsor must have accepted the current offer. If the offer includes a kiosk, one
-- free venue-approved kiosk is given in the same step (two confirmations at once can never get the same kiosk).
create or replace function public.sponsor_confirm(p_app uuid, p_kiosk uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; o record; kid uuid; klabel text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into a from public.sponsor_applications where id = p_app for update;
  if a.status <> 'offer_sent' then raise exception 'bad_status'; end if;
  select * into o from public.sponsor_offers where application_id = p_app and accepted_at is not null and withdrawn_at is null
  order by version desc limit 1;
  if o.id is null then raise exception 'offer_not_accepted'; end if;
  if o.kiosk_included then
    if a.event_id is null then raise exception 'no_event'; end if;
    update public.event_kiosks k set application_id = p_app, allocated_at = now()
    where k.id = (select k2.id from public.event_kiosks k2
                  where k2.event_id = a.event_id and k2.venue_approved and k2.application_id is null
                    and (p_kiosk is null or k2.id = p_kiosk)
                    and (not a.needs_sampling or k2.allows_sampling) and (not a.needs_selling or k2.allows_selling)
                    and (not a.needs_power or k2.has_power)
                  order by k2.label limit 1 for update skip locked)
      and k.application_id is null
    returning k.id, k.label into kid, klabel;
    if kid is null then raise exception 'no_kiosk_free'; end if;
  end if;
  update public.sponsor_applications set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now(), updated_at = now() where id = p_app;
  perform public.sponsor_log(p_app, 'offer_sent', 'confirmed', case when kid is null then null else 'kiosk ' || klabel end);
  return jsonb_build_object('kiosk_id', kid, 'kiosk', klabel);
end $$;
revoke all on function public.sponsor_confirm(uuid, uuid) from public, anon;
grant execute on function public.sponsor_confirm(uuid, uuid) to authenticated;

-- Admins approve, reject or pause a campaign. Approval checks: the business is public, the picture is one of the
-- business's own public pictures, the link goes to an allowed address, and a sponsor card's sponsor is confirmed.
create or replace function public.ad_campaign_review(p_campaign uuid, p_decision text, p_note text default null,
  p_package text default null, p_weight int default null)
returns void language plpgsql security definer set search_path = public as $$
declare c record; b record; host text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null then raise exception 'not_found'; end if;
  if p_decision = 'reject' then
    if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'reason_needed'; end if;
    update public.ad_campaigns set status = 'rejected', review_note = p_note, updated_at = now() where id = p_campaign;
    return;
  elsif p_decision = 'pause' then
    update public.ad_campaigns set status = 'paused', review_note = coalesce(p_note, review_note), updated_at = now() where id = p_campaign;
    return;
  elsif p_decision <> 'approve' then raise exception 'bad_input'; end if;
  if c.status not in ('submitted', 'paused') then raise exception 'bad_status'; end if;
  if not public.business_is_public(c.business_id) then raise exception 'business_not_public'; end if;
  select * into b from public.businesses where id = c.business_id;
  if c.image_url is not null and not coalesce(c.image_url = b.logo_url or c.image_url = b.cover_url or c.image_url = any (b.photos), false) then
    raise exception 'image_not_public';
  end if;
  host := lower(substring(c.destination_url from '^https://([^/:?#]+)'));
  if host is null or not coalesce(host in ('flameph.org', 'www.flameph.org', 'marketplaceph.com', 'www.marketplaceph.com',
        'negosyodepot.com', 'www.negosyodepot.com', 'managerspizza.com', 'www.managerspizza.com')
      or host like '%.flameph.org'
      -- or the same site as one of the links already on the business's own listing (its website, shop, page)
      or host in (select lower(substring(u from '^https://([^/:?#]+)')) from unnest(array[b.website_url, b.marketplaceph_url,
                    b.shopee_url, b.lazada_url, b.facebook_url, b.tiktok_url, b.instagram_url, b.google_business_url]) u
                  where u is not null and lower(substring(u from '^https://([^/:?#]+)')) not in ('facebook.com', 'www.facebook.com',
                    'tiktok.com', 'www.tiktok.com', 'instagram.com', 'www.instagram.com', 'shopee.ph', 'lazada.com.ph', 'google.com', 'www.google.com', 'maps.google.com', 'g.co'))
      or c.destination_url in (b.facebook_url, b.tiktok_url, b.instagram_url, b.shopee_url, b.lazada_url, b.google_business_url), false) then
    raise exception 'destination_not_allowed';
  end if;
  if c.kind = 'workshop_sponsor' and not exists (select 1 from public.sponsor_applications a
       where a.id = c.application_id and a.status in ('confirmed', 'delivered') and a.business_id = c.business_id) then
    raise exception 'not_a_confirmed_sponsor';
  end if;
  if not exists (select 1 from public.ad_campaign_placements where campaign_id = p_campaign) then raise exception 'no_placement'; end if;
  update public.ad_campaigns set status = 'approved', approved_by = auth.uid(), approved_at = now(), review_note = p_note,
    package = coalesce(p_package, package), rotation_weight = coalesce(p_weight, rotation_weight), updated_at = now()
  where id = p_campaign;
  insert into public.audit_log (actor_id, action, table_name, row_id, detail)
  values (auth.uid(), 'ad_campaign_approve', 'ad_campaigns', p_campaign::text, jsonb_build_object('kind', c.kind));
end $$;
revoke all on function public.ad_campaign_review(uuid, text, text, text, int) from public, anon;
grant execute on function public.ad_campaign_review(uuid, text, text, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 7c. Public functions (visitors too). Only approved card fields and counts. Empty when the switch is off.
-- ---------------------------------------------------------------------------
-- Approved cards for one placement. Matches city / province / region / category / event when given; a placement with
-- those left blank matches anywhere. A campaign whose business stops being public, whose dates pass, or whose sponsor
-- is cancelled disappears at once. Fair rotation: random, weighted by rotation_weight.
create or replace function public.ad_cards(p_placement text, p_city text default null, p_event uuid default null,
  p_category text default null, p_limit int default 1)
returns table (campaign_id uuid, label text, headline text, body text, cta text, destination_url text, image_url text,
  image_alt text, business_name text, business_slug text, business_city text, business_province text,
  kiosk_label text, kiosk_map_url text)
language sql stable security definer set search_path = public as $$
  with place as (select c.code, c.province_code, c.region_code from public.ph_cities c where c.code = p_city),
  hits as (
    select distinct on (c.id) c.*, b.name as b_name, b.slug as b_slug, b.city as b_city, b.province as b_province
    from public.ad_campaigns c
    join public.ad_campaign_placements p on p.campaign_id = c.id and p.placement = p_placement
    join public.businesses b on b.id = c.business_id
    left join place on true
    where public.sponsor_flag('placements.' || p_placement)
      and c.status = 'approved' and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
      and public.business_is_public(c.business_id)
      and (c.kind = 'paid_ad' or exists (select 1 from public.sponsor_applications a
            where a.id = c.application_id and a.status in ('confirmed', 'delivered')))
      and (p.event_id is null or p.event_id = p_event)
      and (p.city_code is null or p.city_code = place.code)
      and (p.province_code is null or p.province_code = place.province_code)
      and (p.region_code is null or p.region_code = place.region_code)
      and (p.category is null or lower(p.category) = lower(p_category))
      -- Never put a paid ad in "Meet the Sponsors": that block is for confirmed sponsors of that event only.
      and (p_placement <> 'event_meet_sponsors' or (c.kind = 'workshop_sponsor' and c.event_id = p_event))
  )
  select h.id, case h.kind when 'workshop_sponsor' then 'Workshop Sponsor' else 'Advertisement' end, h.headline, h.body,
    h.cta, h.destination_url, h.image_url, coalesce(h.image_alt, h.b_name), h.b_name, h.b_slug, h.b_city, h.b_province,
    k.label, k.map_url
  from hits h left join public.event_kiosks k on k.application_id = h.application_id and k.event_id = p_event
  order by -ln(greatest(random(), 1e-9)) / h.rotation_weight
  limit least(greatest(coalesce(p_limit, 1), 1), 6);
$$;
revoke all on function public.ad_cards(text, text, uuid, text, int) from public;
grant execute on function public.ad_cards(text, text, uuid, text, int) to anon, authenticated;

-- Numbers a would-be sponsor may see for one published event: people interested in that city (the same verified count
-- as the public counter), confirmed seats, and free venue-approved kiosks. No names.
create or replace function public.event_sponsor_numbers(p_event uuid)
returns table (interested int, confirmed_seats int, capacity int, kiosks_free int)
language sql stable security definer set search_path = public as $$
  select case when e.program_key is not null and e.city_code is not null
              then public.workshop_city_count(e.program_key, e.city_code) end,
    (select count(*)::int from public.event_registrations r where r.event_id = e.id and r.status = 'confirmed'),
    e.capacity,
    case when public.sponsor_flag('kiosks') then
      (select count(*)::int from public.event_kiosks k where k.event_id = e.id and k.venue_approved and k.application_id is null) end
  from public.events e
  where e.id = p_event and e.published and public.sponsor_flag('sponsor_onboarding');
$$;
revoke all on function public.event_sponsor_numbers(uuid) from public;
grant execute on function public.event_sponsor_numbers(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7d. Server only: count a view, click or kiosk QR scan (the website's server calls this with its secret key).
-- ---------------------------------------------------------------------------
create or replace function public.ad_metric_record(p_campaign uuid, p_placement text, p_kind text, p_fingerprint text)
returns boolean language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Manila')::date; fresh boolean;
begin
  if p_kind not in ('view', 'click', 'qr_scan') or not (p_placement = any (public.ad_placement_keys())) then raise exception 'bad_input'; end if;
  if not exists (select 1 from public.ad_campaigns c where c.id = p_campaign and c.status = 'approved') then return false; end if;
  insert into public.ad_metric_seen (fingerprint, seen_on) values (p_fingerprint, today) on conflict do nothing;
  get diagnostics fresh = row_count;
  if not fresh then return false; end if;
  insert into public.ad_metrics_daily (campaign_id, placement, day, views, clicks, qr_scans)
  values (p_campaign, p_placement, today, (p_kind = 'view')::int, (p_kind = 'click')::int, (p_kind = 'qr_scan')::int)
  on conflict (campaign_id, placement, day) do update set
    views = ad_metrics_daily.views + excluded.views, clicks = ad_metrics_daily.clicks + excluded.clicks,
    qr_scans = ad_metrics_daily.qr_scans + excluded.qr_scans;
  return true;
end $$;
revoke all on function public.ad_metric_record(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ad_metric_record(uuid, text, text, text) to service_role;

create or replace function public.ad_metric_purge() returns int
language sql security definer set search_path = public as $$
  with d as (delete from public.ad_metric_seen where seen_on < (now() at time zone 'Asia/Manila')::date - 2 returning 1)
  select count(*)::int from d;
$$;
revoke all on function public.ad_metric_purge() from public, anon, authenticated;
grant execute on function public.ad_metric_purge() to service_role;
