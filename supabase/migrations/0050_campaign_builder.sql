-- Workshop Pilot Phase 6 (guide step 06): shared campaign builder for Workshop Sponsor and Paid Advertisement. 13 Dec 2026.
-- PROPOSED: not applied to the live database. Apply BEFORE merging the pull request that uses it.
-- Additive only: new columns (with safe defaults) on ad_campaigns, two new tables (ad_packages, ad_campaign_history),
-- two protective triggers and new functions. No row is changed or removed (the live database has no campaigns yet).
-- Take a backup before applying. Undo: supabase/rollback/0050_campaign_builder_undo.sql.
-- Tests (local copy only): supabase/tests/0050-database-tests.sql.
--
-- REUSED from 0046 (not rebuilt): ad_campaigns, ad_campaign_placements (eligible pages, city / province / region,
-- category, event), ad_metrics_daily, the sponsor_pilot switches ("campaigns" and one per placement), business_is_public()
-- (the directory's own "is this listing public" rule), sponsor_applications + sponsor_offers (the confirmed sponsor and
-- the exact placements and dates in the offer they accepted). From 0020: member_minisites (published mini-websites).
-- From 0003: business_products (products and services on the listing). Field privacy (businesses.field_visibility):
-- members-only links or products are never used on a public card.
--
-- NEW in this file:
--   1. ad_campaigns gets: what the card is about (listing, mini-website or product), the picture chosen from the
--      business's own public pictures (stored as the same file path the listing uses, never a copied file), the
--      package asked for, a rotation policy, and why a campaign is paused.
--   2. ad_packages: which placements, rotation share and pinning each package allows. Sponsor packages follow the tier
--      in the sponsor's accepted offer; paid packages are quoted by the FLAME PH team (no payment on this website).
--   3. ad_campaign_history: every status change, append-only.
--   4. Checks in one place, ad_campaign_problems(): owner, public listing, published mini-website / product, public
--      picture, allowed link, dates, placements in the package, sponsor placements and dates inside the accepted offer,
--      pilot area, event still published, sponsor still confirmed. Used when the owner sends it for review, when an
--      admin approves, on EVERY card served, and by the hourly sweep that pauses a campaign whose listing, mini-website,
--      product, picture or link stopped being public.
--   5. Paid campaigns can never become sponsors: the type is locked after the first save, and paid ads can never be
--      placed in sponsor-only places (Meet the Sponsors, the homepage Sponsor Spotlight, kiosk QR).
--   6. Builder functions for owners (options, save, send for review, pause, resume, list, detail) and admins (list,
--      review), and campaign_cards() for the public placements (Phase 7 mounts them). ad_cards() from 0046 now reads
--      through the same checks. The 0046 save / submit / review / pause functions are no longer callable from the
--      browser (they did not have these checks); the undo file gives them back.

-- ---------------------------------------------------------------------------
-- 1. New columns on ad_campaigns (all optional or with defaults; existing rows, if any, keep working).
-- ---------------------------------------------------------------------------
alter table public.ad_campaigns
  add column if not exists source_kind text not null default 'listing',
  add column if not exists source_ref text,
  add column if not exists image_kind text,
  add column if not exists image_path text,
  add column if not exists requested_package text,
  add column if not exists rotation_policy text not null default 'weighted',
  add column if not exists pause_reason text,
  add column if not exists paused_at timestamptz,
  add column if not exists submitted_at timestamptz;
do $$ begin
  alter table public.ad_campaigns add constraint ad_campaigns_source_kind_check check (source_kind in ('listing', 'minisite', 'product'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ad_campaigns add constraint ad_campaigns_source_ref_check check (
    (source_kind = 'listing' and source_ref is null) or (source_kind <> 'listing' and source_ref ~ '^[0-9a-f-]{36}$'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ad_campaigns add constraint ad_campaigns_image_check check (
    (image_kind is null and image_path is null) or (image_kind in ('logo', 'cover', 'photo', 'product') and char_length(image_path) between 1 and 500));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ad_campaigns add constraint ad_campaigns_rotation_policy_check check (rotation_policy in ('weighted', 'equal', 'pinned'));
exception when duplicate_object then null; end $$;
do $$ begin
  -- Pinning (always first in its slot) is only for featured Workshop Sponsors, never for a paid ad.
  alter table public.ad_campaigns add constraint ad_campaigns_pinned_sponsor_only check (rotation_policy <> 'pinned' or kind = 'workshop_sponsor');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ad_campaigns add constraint ad_campaigns_pause_reason_check check (pause_reason is null or pause_reason in
    ('owner', 'admin', 'asset_unpublished', 'destination_invalid', 'sponsor_ended', 'checks_failed'));
exception when duplicate_object then null; end $$;

-- A campaign's type (Workshop Sponsor or Advertisement) and owner never change after it is made. So a paid campaign can
-- never turn into a sponsor card, and a sponsor card cannot be moved to someone else.
create or replace function public.ad_campaigns_lock() returns trigger language plpgsql as $$
begin
  if new.kind is distinct from old.kind then raise exception 'kind_locked'; end if;
  if new.owner_id is distinct from old.owner_id or new.business_id is distinct from old.business_id then raise exception 'owner_locked'; end if;
  return new;
end $$;
drop trigger if exists ad_campaigns_lock on public.ad_campaigns;
create trigger ad_campaigns_lock before update on public.ad_campaigns for each row execute function public.ad_campaigns_lock();

-- Places only a confirmed Workshop Sponsor may appear.
create or replace function public.ad_sponsor_only_placements() returns text[]
language sql immutable as $$ select array['event_meet_sponsors', 'home_sponsor_spotlight', 'kiosk_qr'] $$;

create or replace function public.ad_campaign_placements_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.placement = any (public.ad_sponsor_only_placements())
     and exists (select 1 from public.ad_campaigns c where c.id = new.campaign_id and c.kind = 'paid_ad') then
    raise exception 'sponsor_only_placement';
  end if;
  return new;
end $$;
drop trigger if exists ad_campaign_placements_guard on public.ad_campaign_placements;
create trigger ad_campaign_placements_guard before insert or update on public.ad_campaign_placements
  for each row execute function public.ad_campaign_placements_guard();

-- ---------------------------------------------------------------------------
-- 2. Packages: what each package allows. Public (labels and placement names only). Admins change them later in SQL.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_packages (
  key text primary key check (key ~ '^[a-z0-9_-]{2,40}$'),
  kind text not null check (kind in ('workshop_sponsor', 'paid_ad')),
  label text not null check (char_length(label) between 2 and 80),
  sponsor_tier text check (sponsor_tier in ('community', 'kiosk_demo', 'featured')),
  placements text[] not null check (placements <@ public.ad_placement_keys() and cardinality(placements) >= 1),
  max_weight int not null default 1 check (max_weight between 1 and 10),
  allow_pinned boolean not null default false,
  max_areas int not null default 5 check (max_areas between 1 and 20),
  active boolean not null default true,
  sort int not null default 0,
  check ((kind = 'workshop_sponsor') = (sponsor_tier is not null)),
  check (kind = 'workshop_sponsor' or not (placements && public.ad_sponsor_only_placements())),
  check (kind = 'workshop_sponsor' or not allow_pinned)
);
alter table public.ad_packages enable row level security;
revoke all on public.ad_packages from anon, authenticated;
grant select on public.ad_packages to anon, authenticated;
drop policy if exists ad_packages_read on public.ad_packages;
create policy ad_packages_read on public.ad_packages for select using (active);

insert into public.ad_packages (key, kind, label, sponsor_tier, placements, max_weight, allow_pinned, max_areas, sort) values
 ('sponsor_community', 'workshop_sponsor', 'Community Sponsor', 'community', array['event_meet_sponsors', 'chapter_locality'], 1, false, 3, 10),
 ('sponsor_kiosk_demo', 'workshop_sponsor', 'Kiosk & Demo Sponsor', 'kiosk_demo', array['event_meet_sponsors', 'chapter_locality', 'kiosk_qr'], 2, false, 3, 20),
 ('sponsor_featured', 'workshop_sponsor', 'Featured Event Sponsor', 'featured',
   array['event_meet_sponsors', 'chapter_locality', 'home_sponsor_spotlight', 'events_list_block', 'kiosk_qr'], 5, true, 5, 30),
 ('ad_local', 'paid_ad', 'Local Advertisement (chapter and city pages)', null, array['chapter_locality'], 2, false, 3, 40),
 ('ad_events', 'paid_ad', 'Events Advertisement (city pages and events lists)', null, array['chapter_locality', 'events_list_block'], 3, false, 5, 50),
 ('ad_directory', 'paid_ad', 'Directory Advertisement (labelled directory slot, when switched on)', null,
   array['chapter_locality', 'events_list_block', 'directory_slot'], 5, false, 5, 60)
on conflict (key) do nothing;

do $$ begin
  alter table public.ad_campaigns add constraint ad_campaigns_requested_package_fkey foreign key (requested_package) references public.ad_packages(key);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 3. History: every status change, append-only. The owner reads their own; admins read through the functions.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_campaign_history (
  id bigserial primary key,
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_id uuid references auth.users(id) on delete set null,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists ad_campaign_history_campaign on public.ad_campaign_history (campaign_id, created_at);
alter table public.ad_campaign_history enable row level security;
revoke all on public.ad_campaign_history from anon, authenticated;

create or replace function public.ad_campaign_log(p_campaign uuid, p_from text, p_to text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into public.ad_campaign_history (campaign_id, from_status, to_status, actor_id, note) values (p_campaign, p_from, p_to, auth.uid(), p_note);
$$;
revoke all on function public.ad_campaign_log(uuid, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. A business's public assets: the links a card may point to, and the pictures it may use. These are read live from
--    the listing every time (nothing is copied), and members-only links or products are left out.
-- ---------------------------------------------------------------------------
create or replace function public.ad_business_destinations(p_business uuid)
returns table (key text, label text, url text)
language sql stable security definer set search_path = public as $$
  with b as (select x.*, coalesce(x.field_visibility->>'links', 'public') = 'public' as links_ok,
                    coalesce(x.field_visibility->>'products', 'public') = 'public' as products_ok
             from public.businesses x where x.id = p_business)
  select 'listing', 'Your FLAME PH business page', 'https://www.flameph.org/members/' || b.slug from b
  union all
  select 'listing_products', 'Products on your FLAME PH business page', 'https://www.flameph.org/members/' || b.slug || '#products'
  from b where b.products_ok and exists (select 1 from public.business_products p where p.business_id = b.id)
  union all
  select 'minisite:' || m.site_id, 'Mini-website: ' || m.name, 'https://www.flameph.org/business/' || m.slug
  from b join public.member_minisites m on m.owner_id = b.owner_id and m.published
  union all
  select 'product:' || p.id, 'Product link: ' || p.name, p.link_url
  from b join public.business_products p on p.business_id = b.id
  where b.products_ok and p.link_url ~ '^https://[^[:space:]]+$' and char_length(p.link_url) <= 500
  union all
  select 'link:' || l.k, l.label, l.u
  from b, lateral (values ('website_url', 'Your website', b.website_url), ('marketplaceph_url', 'Your MarketplacePH store', b.marketplaceph_url),
                          ('shopee_url', 'Your Shopee shop', b.shopee_url), ('lazada_url', 'Your Lazada shop', b.lazada_url),
                          ('facebook_url', 'Your Facebook page', b.facebook_url), ('instagram_url', 'Your Instagram', b.instagram_url),
                          ('tiktok_url', 'Your TikTok', b.tiktok_url), ('google_business_url', 'Your Google Business profile', b.google_business_url)) l(k, label, u)
  where b.links_ok and l.u ~ '^https://[^[:space:]]+$' and char_length(l.u) <= 500;
$$;
revoke all on function public.ad_business_destinations(uuid) from public, anon, authenticated;

create or replace function public.ad_business_images(p_business uuid)
returns table (key text, kind text, label text, path text)
language sql stable security definer set search_path = public as $$
  with b as (select x.*, coalesce(x.field_visibility->>'products', 'public') = 'public' as products_ok from public.businesses x where x.id = p_business)
  select 'logo', 'logo', 'Logo', b.logo_url from b where nullif(btrim(b.logo_url), '') is not null
  union all
  select 'cover', 'cover', 'Cover photo', b.cover_url from b where nullif(btrim(b.cover_url), '') is not null
  union all
  select 'photo:' || u.o, 'photo', 'Photo ' || u.o, u.ph from b, unnest(b.photos) with ordinality u(ph, o) where nullif(btrim(u.ph), '') is not null
  union all
  select 'product:' || p.id, 'product', 'Product photo: ' || p.name, p.photo_path
  from b join public.business_products p on p.business_id = b.id where b.products_ok and nullif(btrim(p.photo_path), '') is not null;
$$;
revoke all on function public.ad_business_images(uuid) from public, anon, authenticated;

-- The thing the card is about: the listing itself, one of the owner's PUBLISHED mini-websites, or one product or
-- service on the listing. Returns its title and category, or nothing when it is not public (any more).
create or replace function public.ad_source(p_business uuid, p_kind text, p_ref text)
returns table (title text, category text)
language sql stable security definer set search_path = public as $$
  select b.name, b.sector from public.businesses b where b.id = p_business and p_kind = 'listing'
  union all
  select m.name, coalesce(m.category, b.sector) from public.businesses b
  join public.member_minisites m on m.owner_id = b.owner_id and m.published and m.site_id::text = p_ref
  where b.id = p_business and p_kind = 'minisite'
  union all
  select p.name, b.sector from public.businesses b join public.business_products p on p.business_id = b.id and p.id::text = p_ref
  where b.id = p_business and p_kind = 'product' and coalesce(b.field_visibility->>'products', 'public') = 'public';
$$;
revoke all on function public.ad_source(uuid, text, text) from public, anon, authenticated;

-- The newest offer a sponsor accepted (the one their confirmation used).
create or replace function public.ad_sponsor_offer(p_app uuid) returns public.sponsor_offers
language sql stable security definer set search_path = public as $$
  select o.* from public.sponsor_offers o where o.application_id = p_app and o.accepted_at is not null and o.withdrawn_at is null
  order by o.version desc limit 1;
$$;
revoke all on function public.ad_sponsor_offer(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Every check in one place. Empty list = fine. Used at review, approval, serving and by the hourly sweep.
-- ---------------------------------------------------------------------------
create or replace function public.ad_campaign_problems(p_campaign uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare c record; b record; a record; o public.sponsor_offers; pk record; pr text[] := '{}'; pl record; regions jsonb; n int;
begin
  select * into c from public.ad_campaigns where id = p_campaign;
  if c.id is null then return array['not_found']; end if;
  select * into b from public.businesses where id = c.business_id;
  if b.id is null or b.owner_id is distinct from c.owner_id then pr := pr || 'not_owner'::text; end if;
  if not public.business_is_public(c.business_id) then pr := pr || 'business_not_public'::text; end if;
  if not exists (select 1 from public.ad_source(c.business_id, c.source_kind, c.source_ref)) then pr := pr || 'source_unpublished'::text; end if;
  if (c.image_path is not null and not exists (select 1 from public.ad_business_images(c.business_id) i where i.path = c.image_path))
     or (c.image_url is not null and c.image_path is null) then
    pr := pr || 'image_not_public'::text;
  end if;
  if not exists (select 1 from public.ad_business_destinations(c.business_id) d where d.url = c.destination_url) then
    pr := pr || 'destination_not_allowed'::text;
  end if;
  if c.ends_at is not null and c.ends_at <= now() then pr := pr || 'ended'::text; end if;
  select count(*) into n from public.ad_campaign_placements where campaign_id = c.id;
  if n = 0 then pr := pr || 'no_placement'::text; end if;
  if c.kind = 'paid_ad' and exists (select 1 from public.ad_campaign_placements p where p.campaign_id = c.id
                                    and p.placement = any (public.ad_sponsor_only_placements())) then
    pr := pr || 'sponsor_only_placement'::text;
  end if;
  -- Areas must be inside the pilot (NCR, Central Luzon, CALABARZON by default).
  regions := public.workshop_settings()->'regions';
  if exists (select 1 from public.ad_campaign_placements p left join public.ph_cities ci on ci.code = p.city_code
             where p.campaign_id = c.id and (
               (p.region_code is not null and not regions ? p.region_code)
               or (p.city_code is not null and not regions ? ci.region_code)
               or (p.province_code is not null and not exists (select 1 from public.ph_cities x
                                                               where x.province_code = p.province_code and regions ? x.region_code)))) then
    pr := pr || 'outside_pilot'::text;
  end if;
  -- An event-linked placement only while the event is published and not cancelled.
  if exists (select 1 from public.ad_campaign_placements p join public.events e on e.id = p.event_id
             where p.campaign_id = c.id and (not e.published or e.status = 'cancelled')) then
    pr := pr || 'event_unpublished'::text;
  end if;
  -- Package: placements, how many areas, rotation share and pinning.
  select * into pk from public.ad_packages k where k.key = coalesce(c.package, c.requested_package) and k.active and k.kind = c.kind;
  if pk.key is null then
    pr := pr || 'package_missing'::text;
  else
    if exists (select 1 from public.ad_campaign_placements p where p.campaign_id = c.id and not (p.placement = any (pk.placements))) then
      pr := pr || 'placement_not_in_package'::text;
    end if;
    if (select count(distinct (coalesce(p.region_code, ''), coalesce(p.province_code, ''), coalesce(p.city_code, '')))
        from public.ad_campaign_placements p where p.campaign_id = c.id) > pk.max_areas then
      pr := pr || 'too_many_areas'::text;
    end if;
    if c.rotation_weight > pk.max_weight or (c.rotation_policy = 'pinned' and not pk.allow_pinned) then
      pr := pr || 'rotation_not_in_package'::text;
    end if;
  end if;
  -- Workshop Sponsor: still confirmed (or delivered), same business and owner, and every placement and date is inside
  -- the offer they accepted.
  if c.kind = 'workshop_sponsor' then
    select * into a from public.sponsor_applications where id = c.application_id;
    if a.id is null or a.status not in ('confirmed', 'delivered') or a.business_id <> c.business_id or a.applicant_id <> c.owner_id then
      pr := pr || 'not_a_confirmed_sponsor'::text;
    else
      o := public.ad_sponsor_offer(a.id);
      if o.id is null then
        pr := pr || 'not_a_confirmed_sponsor'::text;
      else
        if pk.key is not null and pk.sponsor_tier is distinct from o.tier then pr := pr || 'package_not_for_tier'::text; end if;
        if a.event_id is distinct from c.event_id then pr := pr || 'event_mismatch'::text; end if;
        for pl in select distinct p.placement from public.ad_campaign_placements p where p.campaign_id = c.id loop
          if not exists (
            select 1 from jsonb_array_elements(o.deliverables) d
            where coalesce(d->>'channel', d->>'placement') = case pl.placement when 'kiosk_qr' then 'kiosk' else pl.placement end
              and (coalesce(d->>'starts', '') !~ '^\d{4}-\d{2}-\d{2}$'
                   or (c.starts_at is not null and c.starts_at >= ((d->>'starts')::date::timestamp at time zone 'Asia/Manila')))
              and (coalesce(d->>'ends', '') !~ '^\d{4}-\d{2}-\d{2}$'
                   or (c.ends_at is not null and c.ends_at <= (((d->>'ends')::date + 1)::timestamp at time zone 'Asia/Manila')))) then
            pr := pr || 'placement_not_in_offer'::text;
            exit;
          end if;
        end loop;
      end if;
    end if;
  end if;
  -- Meet the Sponsors and kiosk QR belong to one event.
  if exists (select 1 from public.ad_campaign_placements p where p.campaign_id = c.id
             and p.placement in ('event_meet_sponsors', 'kiosk_qr') and (p.event_id is null or p.event_id is distinct from c.event_id)) then
    pr := pr || 'needs_event'::text;
  end if;
  return pr;
end $$;
revoke all on function public.ad_campaign_problems(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6a. Owner functions (sponsors and advertisers)
-- ---------------------------------------------------------------------------
-- Everything the builder needs for the signed-in member: their PUBLIC listings with the mini-websites, products,
-- pictures and links they may use, their confirmed sponsorships (with the placements and dates in the accepted offer),
-- and the active packages. Listings that are not public yet are only counted.
create or replace function public.campaign_builder_options() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'on', public.sponsor_flag('campaigns'),
    'verified', public.workshop_member_verified(me),
    'not_public_count', (select count(*) from public.businesses b where b.owner_id = me and not public.business_is_public(b.id)),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', b.name, 'slug', b.slug, 'sector', b.sector, 'city', b.city, 'province', b.province,
        'sources', (select jsonb_agg(s) from (
            select jsonb_build_object('kind', 'listing', 'ref', null, 'title', b.name, 'category', b.sector) s
            union all
            select jsonb_build_object('kind', 'minisite', 'ref', m.site_id, 'title', m.name, 'category', coalesce(m.category, b.sector))
            from public.member_minisites m where m.owner_id = me and m.published
            union all
            select jsonb_build_object('kind', 'product', 'ref', p.id, 'title', p.name, 'category', b.sector)
            from public.business_products p where p.business_id = b.id and coalesce(b.field_visibility->>'products', 'public') = 'public') x),
        'images', coalesce((select jsonb_agg(jsonb_build_object('key', i.key, 'kind', i.kind, 'label', i.label, 'path', i.path))
                            from public.ad_business_images(b.id) i), '[]'::jsonb),
        'destinations', coalesce((select jsonb_agg(jsonb_build_object('key', d.key, 'label', d.label, 'url', d.url))
                                  from public.ad_business_destinations(b.id) d), '[]'::jsonb)) order by b.name)
      from public.businesses b where b.owner_id = me and public.business_is_public(b.id)), '[]'::jsonb),
    'sponsorships', coalesce((select jsonb_agg(jsonb_build_object(
        'application_id', a.id, 'business_id', a.business_id, 'kind', a.kind, 'status', a.status,
        'tier', coalesce(o.tier, a.tier), 'package', 'sponsor_' || coalesce(o.tier, a.tier),
        'event_id', a.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at,
        'city_code', coalesce(a.city_code, e.city_code), 'deliverables', coalesce(o.deliverables, '[]'::jsonb)) order by a.created_at desc)
      from public.sponsor_applications a
      left join lateral (select * from public.ad_sponsor_offer(a.id)) o on true
      left join public.events e on e.id = a.event_id
      where a.applicant_id = me and a.status in ('confirmed', 'delivered')), '[]'::jsonb),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('key', k.key, 'kind', k.kind, 'label', k.label, 'sponsor_tier', k.sponsor_tier,
        'placements', k.placements, 'max_weight', k.max_weight, 'allow_pinned', k.allow_pinned, 'max_areas', k.max_areas) order by k.sort)
      from public.ad_packages k where k.active), '[]'::jsonb));
end $$;
revoke all on function public.campaign_builder_options() from public, anon;
grant execute on function public.campaign_builder_options() to authenticated;

-- Save a campaign (new when p_campaign is null; the same p_request returns the same campaign, safe to retry). Saving an
-- approved or paused campaign puts it back to draft: it must be reviewed again before it shows, and the package,
-- rotation share and policy that the FLAME PH team set are cleared for that review.
-- p_input: business_id, kind (workshop_sponsor | paid_ad), application_id (sponsors), package (paid ads),
-- source_kind / source_ref, image_path, image_alt, headline, body, cta, destination_url, starts_at, ends_at,
-- placements: [{placement, region_code, province_code, city_code, category}].
create or replace function public.campaign_save(p_request uuid, p_input jsonb, p_campaign uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i jsonb := p_input; biz uuid; k text; app record; app_id uuid; o public.sponsor_offers; pkg text; ev uuid;
  cid uuid; c record; pl jsonb; src_kind text; src_ref text; img text; img_kind text; dest text; st timestamptz; en timestamptz;
  head text; bod text; ct text; alt text; plc text; reg text; prov text; city text; cat text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.sponsor_flag('campaigns') then raise exception 'campaigns_off'; end if;
  if p_request is null or jsonb_typeof(i) is distinct from 'object' then raise exception 'bad_input'; end if;
  if p_campaign is null then
    select id into cid from public.ad_campaigns where owner_id = me and request_key = p_request;
    if cid is not null then return cid; end if;
  end if;
  if not public.workshop_member_verified(me) then raise exception 'not_verified'; end if;
  biz := (i->>'business_id')::uuid;
  if not exists (select 1 from public.businesses b where b.id = biz and b.owner_id = me) then raise exception 'not_your_business'; end if;
  if not public.business_is_public(biz) then raise exception 'business_not_public'; end if;
  k := i->>'kind';
  if p_campaign is not null then
    select * into c from public.ad_campaigns where id = p_campaign and owner_id = me for update;
    if c.id is null or c.status = 'ended' then raise exception 'not_allowed'; end if;
    if c.kind <> k then raise exception 'kind_locked'; end if;
    if c.business_id <> biz then raise exception 'owner_locked'; end if;
  end if;
  if k = 'workshop_sponsor' then
    select * into app from public.sponsor_applications a
    where a.id = (i->>'application_id')::uuid and a.applicant_id = me and a.business_id = biz and a.status in ('confirmed', 'delivered');
    if app.id is null then raise exception 'not_a_confirmed_sponsor'; end if;
    app_id := app.id;
    o := public.ad_sponsor_offer(app.id);
    pkg := 'sponsor_' || coalesce(o.tier, app.tier);
    ev := app.event_id;
  elsif k = 'paid_ad' then
    pkg := i->>'package';
    if not exists (select 1 from public.ad_packages p where p.key = pkg and p.kind = 'paid_ad' and p.active) then raise exception 'package_missing'; end if;
    ev := null;
  else
    raise exception 'bad_input';
  end if;
  src_kind := coalesce(nullif(i->>'source_kind', ''), 'listing');
  src_ref := case when src_kind = 'listing' then null else nullif(i->>'source_ref', '') end;
  if src_kind not in ('listing', 'minisite', 'product') then raise exception 'bad_input'; end if;
  if not exists (select 1 from public.ad_source(biz, src_kind, src_ref)) then raise exception 'source_unpublished'; end if;
  img := nullif(btrim(coalesce(i->>'image_path', '')), '');
  if img is not null then
    select im.kind into img_kind from public.ad_business_images(biz) im where im.path = img limit 1;
    if img_kind is null then raise exception 'image_not_public'; end if;
  end if;
  dest := i->>'destination_url';
  if dest is null or not exists (select 1 from public.ad_business_destinations(biz) d where d.url = dest) then raise exception 'destination_not_allowed'; end if;
  st := nullif(i->>'starts_at', '')::timestamptz;
  en := nullif(i->>'ends_at', '')::timestamptz;
  if (en is not null and en <= now()) or (st is not null and en is not null and en <= st) then raise exception 'bad_dates'; end if;
  head := btrim(coalesce(i->>'headline', ''));
  bod := nullif(btrim(coalesce(i->>'body', '')), '');
  ct := btrim(coalesce(i->>'cta', ''));
  alt := nullif(btrim(coalesce(i->>'image_alt', '')), '');
  if char_length(head) not between 3 and 60 or char_length(coalesce(bod, '')) > 140 or char_length(ct) not between 2 and 24
     or char_length(coalesce(alt, '')) > 160 then
    raise exception 'bad_text';
  end if;
  if jsonb_typeof(i->'placements') is distinct from 'array' or jsonb_array_length(i->'placements') not between 1 and 20 then raise exception 'no_placement'; end if;

  if p_campaign is null then
    insert into public.ad_campaigns (kind, business_id, owner_id, application_id, event_id, headline, body, cta, destination_url,
      image_url, image_alt, image_kind, image_path, source_kind, source_ref, requested_package, starts_at, ends_at, request_key)
    values (k, biz, me, app_id, ev, head, bod, ct, dest, null, alt, img_kind, img, src_kind, src_ref, pkg, st, en, p_request)
    returning id into cid;
    perform public.ad_campaign_log(cid, null, 'draft', null);
  else
    update public.ad_campaigns set application_id = app_id, event_id = ev, headline = head, body = bod, cta = ct,
      destination_url = dest, image_url = null, image_alt = alt, image_kind = img_kind, image_path = img, source_kind = src_kind,
      source_ref = src_ref, requested_package = pkg, package = null, rotation_weight = 1, rotation_policy = 'weighted',
      starts_at = st, ends_at = en, status = 'draft',
      approved_by = null, approved_at = null, pause_reason = null, paused_at = null, updated_at = now()
    where id = p_campaign
    returning id into cid;
    if c.status <> 'draft' then perform public.ad_campaign_log(cid, c.status, 'draft', 'edited by the owner'); end if;
    delete from public.ad_campaign_placements where campaign_id = cid;
  end if;
  for pl in select * from jsonb_array_elements(i->'placements') loop
    plc := pl->>'placement';
    if plc is null or not (plc = any (public.ad_placement_keys())) then raise exception 'bad_placement'; end if;
    reg := nullif(pl->>'region_code', ''); prov := nullif(pl->>'province_code', ''); city := nullif(pl->>'city_code', '');
    cat := nullif(btrim(coalesce(pl->>'category', '')), '');
    if (reg is not null and not exists (select 1 from public.ph_regions r where r.code = reg))
       or (prov is not null and not exists (select 1 from public.ph_cities x where x.province_code = prov))
       or (city is not null and not exists (select 1 from public.ph_cities x where x.code = city))
       or char_length(coalesce(cat, '')) > 80 then
      raise exception 'bad_area';
    end if;
    -- A city implies its province and region; keep only the most specific code so matching stays simple.
    if city is not null then reg := null; prov := null; elsif prov is not null then reg := null; end if;
    insert into public.ad_campaign_placements (campaign_id, placement, region_code, province_code, city_code, category, event_id)
    values (cid, plc, reg, prov, city, cat, case when plc in ('event_meet_sponsors', 'kiosk_qr') then ev else null end)
    on conflict do nothing;
  end loop;
  return cid;
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then raise exception 'bad_input';
end $$;
revoke all on function public.campaign_save(uuid, jsonb, uuid) from public, anon;
grant execute on function public.campaign_save(uuid, jsonb, uuid) to authenticated;

-- Send for review. Every check must pass first (the first problem is the error).
create or replace function public.campaign_submit(p_campaign uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c record; pr text[];
begin
  if not public.sponsor_flag('campaigns') then raise exception 'campaigns_off'; end if;
  select * into c from public.ad_campaigns where id = p_campaign and owner_id = auth.uid() for update;
  if c.id is null or c.status not in ('draft', 'rejected') then raise exception 'bad_status'; end if;
  pr := array_remove(public.ad_campaign_problems(p_campaign), 'package_missing');
  if cardinality(pr) > 0 then raise exception '%', pr[1]; end if;
  update public.ad_campaigns set status = 'submitted', submitted_at = now(), updated_at = now() where id = p_campaign;
  perform public.ad_campaign_log(p_campaign, c.status, 'submitted', null);
end $$;
revoke all on function public.campaign_submit(uuid) from public, anon;
grant execute on function public.campaign_submit(uuid) to authenticated;

-- Pause (owner or admin), any time the card is showing.
create or replace function public.campaign_pause(p_campaign uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c record; who text;
begin
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null or auth.uid() is null or not (c.owner_id = auth.uid() or public.is_admin()) then raise exception 'not_allowed'; end if;
  if c.status <> 'approved' then raise exception 'bad_status'; end if;
  who := case when c.owner_id = auth.uid() then 'owner' else 'admin' end;
  update public.ad_campaigns set status = 'paused', pause_reason = who, paused_at = now(), updated_at = now() where id = p_campaign;
  perform public.ad_campaign_log(p_campaign, 'approved', 'paused', coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'paused by ' || who));
end $$;
revoke all on function public.campaign_pause(uuid, text) from public, anon;
grant execute on function public.campaign_pause(uuid, text) to authenticated;

-- Resume: the owner may resume their own pause; an admin may resume any pause. Every check runs again.
create or replace function public.campaign_resume(p_campaign uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c record; pr text[];
begin
  if not public.sponsor_flag('campaigns') then raise exception 'campaigns_off'; end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null or auth.uid() is null then raise exception 'not_allowed'; end if;
  if not (public.is_admin() or (c.owner_id = auth.uid() and c.pause_reason = 'owner')) then raise exception 'not_allowed'; end if;
  if c.status <> 'paused' or c.package is null then raise exception 'bad_status'; end if;
  pr := public.ad_campaign_problems(p_campaign);
  if cardinality(pr) > 0 then raise exception '%', pr[1]; end if;
  update public.ad_campaigns set status = 'approved', pause_reason = null, paused_at = null, updated_at = now() where id = p_campaign;
  perform public.ad_campaign_log(p_campaign, 'paused', 'approved', 'resumed');
end $$;
revoke all on function public.campaign_resume(uuid) from public, anon;
grant execute on function public.campaign_resume(uuid) to authenticated;

-- The owner's campaigns.
create or replace function public.campaign_mine()
returns table (id uuid, kind text, status text, headline text, business_name text, event_title text, starts_at timestamptz,
  ends_at timestamptz, pause_reason text, problems text[], updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.status, c.headline, b.name, e.title, c.starts_at, c.ends_at, c.pause_reason,
    public.ad_campaign_problems(c.id), c.updated_at
  from public.ad_campaigns c join public.businesses b on b.id = c.business_id left join public.events e on e.id = c.event_id
  where c.owner_id = auth.uid()
  order by c.updated_at desc limit 200;
$$;
revoke all on function public.campaign_mine() from public, anon;
grant execute on function public.campaign_mine() to authenticated;

-- One campaign in full, with its card exactly as it would be served, its problems, history and what the viewer may do.
-- The owner or an admin only. No contact details are in it.
create or replace function public.campaign_detail(p_campaign uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c record; b record; s record; pr text[]; adm boolean := public.is_admin(); mine boolean;
begin
  select * into c from public.ad_campaigns where id = p_campaign;
  if c.id is null or auth.uid() is null then raise exception 'not_allowed'; end if;
  mine := c.owner_id = auth.uid();
  if not (mine or adm) then raise exception 'not_allowed'; end if;
  select * into b from public.businesses where id = c.business_id;
  select * into s from public.ad_source(c.business_id, c.source_kind, c.source_ref) limit 1;
  pr := public.ad_campaign_problems(p_campaign);
  return jsonb_build_object(
    'campaign', jsonb_build_object('id', c.id, 'kind', c.kind, 'status', c.status, 'business_id', c.business_id,
      'application_id', c.application_id, 'event_id', c.event_id, 'headline', c.headline, 'body', c.body, 'cta', c.cta,
      'destination_url', c.destination_url, 'image_path', c.image_path, 'image_kind', c.image_kind, 'image_alt', c.image_alt,
      'source_kind', c.source_kind, 'source_ref', c.source_ref, 'package', c.package, 'requested_package', c.requested_package,
      'rotation_weight', c.rotation_weight, 'rotation_policy', c.rotation_policy, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
      'pause_reason', c.pause_reason, 'review_note', c.review_note, 'approved_at', c.approved_at, 'submitted_at', c.submitted_at,
      'created_at', c.created_at, 'updated_at', c.updated_at),
    'card', jsonb_build_object('label', case c.kind when 'workshop_sponsor' then 'Workshop Sponsor' else 'Advertisement' end,
      'headline', c.headline, 'body', c.body, 'cta', c.cta, 'destination_url', c.destination_url, 'image_path', c.image_path,
      'image_alt', coalesce(c.image_alt, b.name), 'business_name', b.name, 'business_slug', b.slug, 'business_category', s.category,
      'business_city', b.city, 'business_province', b.province, 'source_title', s.title,
      'kiosk_label', (select k.label from public.event_kiosks k where k.application_id = c.application_id and k.event_id = c.event_id),
      'event_title', (select e.title from public.events e where e.id = c.event_id)),
    'placements', coalesce((select jsonb_agg(jsonb_build_object('placement', p.placement, 'region_code', p.region_code,
        'province_code', p.province_code, 'city_code', p.city_code, 'category', p.category, 'event_id', p.event_id) order by p.id)
      from public.ad_campaign_placements p where p.campaign_id = c.id), '[]'::jsonb),
    'problems', to_jsonb(pr),
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status, 'note', h.note, 'at', h.created_at,
        'by_owner', h.actor_id = c.owner_id) order by h.created_at) from public.ad_campaign_history h where h.campaign_id = c.id), '[]'::jsonb),
    'can', jsonb_build_object(
      'edit', mine and c.status <> 'ended',
      'submit', mine and c.status in ('draft', 'rejected'),
      'pause', c.status = 'approved' and (mine or adm),
      'resume', c.status = 'paused' and c.package is not null and (adm or (mine and c.pause_reason = 'owner')),
      'review', adm));
end $$;
revoke all on function public.campaign_detail(uuid) from public, anon;
grant execute on function public.campaign_detail(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6b. Admin functions. Final approval of every card is the FLAME PH team's (admins), like sponsor confirmation.
-- ---------------------------------------------------------------------------
create or replace function public.campaign_admin_list(p_status text default null)
returns table (id uuid, kind text, status text, headline text, business_name text, owner_name text, event_title text,
  requested_package text, package text, starts_at timestamptz, ends_at timestamptz, pause_reason text, problems text[],
  submitted_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  return query
  select c.id, c.kind, c.status, c.headline, b.name, pf.full_name, e.title, c.requested_package, c.package, c.starts_at, c.ends_at,
    c.pause_reason, public.ad_campaign_problems(c.id), c.submitted_at, c.updated_at
  from public.ad_campaigns c join public.businesses b on b.id = c.business_id
  left join public.profiles pf on pf.id = c.owner_id left join public.events e on e.id = c.event_id
  where (p_status is null or c.status = p_status) and (p_status is not null or c.status <> 'draft')
  order by (c.status = 'submitted') desc, c.updated_at desc limit 500;
end $$;
revoke all on function public.campaign_admin_list(text) from public, anon;
grant execute on function public.campaign_admin_list(text) to authenticated;

-- Approve (with package, rotation share and policy), reject (reason needed) or pause. Approval runs every check with
-- the chosen package; the first problem stops it.
create or replace function public.campaign_review(p_campaign uuid, p_decision text, p_note text default null,
  p_package text default null, p_weight int default null, p_policy text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c record; pr text[]; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null then raise exception 'not_found'; end if;
  if p_decision = 'reject' then
    if note is null then raise exception 'reason_needed'; end if;
    if c.status not in ('submitted', 'approved', 'paused') then raise exception 'bad_status'; end if;
    update public.ad_campaigns set status = 'rejected', review_note = note, pause_reason = null, paused_at = null, updated_at = now() where id = p_campaign;
    perform public.ad_campaign_log(p_campaign, c.status, 'rejected', note);
    return;
  elsif p_decision = 'pause' then
    if c.status <> 'approved' then raise exception 'bad_status'; end if;
    update public.ad_campaigns set status = 'paused', pause_reason = 'admin', paused_at = now(), review_note = coalesce(note, review_note), updated_at = now() where id = p_campaign;
    perform public.ad_campaign_log(p_campaign, 'approved', 'paused', coalesce(note, 'paused by the FLAME PH team'));
    return;
  elsif p_decision <> 'approve' then
    raise exception 'bad_input';
  end if;
  if c.status not in ('submitted', 'paused') then raise exception 'bad_status'; end if;
  if p_policy is not null and p_policy not in ('weighted', 'equal', 'pinned') then raise exception 'bad_input'; end if;
  if p_weight is not null and p_weight not between 1 and 10 then raise exception 'bad_input'; end if;
  update public.ad_campaigns set package = coalesce(nullif(p_package, ''), c.requested_package),
    rotation_weight = coalesce(p_weight, rotation_weight), rotation_policy = coalesce(p_policy, rotation_policy)
  where id = p_campaign;
  pr := public.ad_campaign_problems(p_campaign);
  if cardinality(pr) > 0 then raise exception '%', pr[1]; end if;
  update public.ad_campaigns set status = 'approved', approved_by = auth.uid(), approved_at = now(), review_note = note,
    pause_reason = null, paused_at = null, updated_at = now()
  where id = p_campaign;
  perform public.ad_campaign_log(p_campaign, c.status, 'approved', note);
  insert into public.audit_log (actor_id, action, table_name, row_id, detail)
  values (auth.uid(), 'ad_campaign_approve', 'ad_campaigns', p_campaign::text,
          jsonb_build_object('kind', c.kind, 'package', coalesce(nullif(p_package, ''), c.requested_package)));
end $$;
revoke all on function public.campaign_review(uuid, text, text, text, int, text) from public, anon;
grant execute on function public.campaign_review(uuid, text, text, text, int, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6c. Public: approved cards for one placement (Phase 7 mounts them). Every check runs on every card served, so a
--     listing, mini-website, product, picture or link that stops being public disappears at once, even before the
--     hourly sweep marks the campaign paused. Paid ads never appear in sponsor-only places. Pinned (featured sponsor)
--     cards come first; the rest rotate at random, weighted by their share ("equal" = same share for all).
-- ---------------------------------------------------------------------------
create or replace function public.campaign_cards(p_placement text, p_city text default null, p_event uuid default null,
  p_category text default null, p_limit int default 1)
returns table (campaign_id uuid, kind text, label text, headline text, body text, cta text, destination_url text,
  image_path text, image_alt text, business_name text, business_slug text, business_category text, business_city text,
  business_province text, source_title text, kiosk_label text, kiosk_map_url text, pinned boolean)
language sql stable security definer set search_path = public as $$
  with place as (select c.code, c.province_code, c.region_code from public.ph_cities c where c.code = p_city),
  hits as (
    select distinct on (c.id) c.*
    from public.ad_campaigns c
    join public.ad_campaign_placements p on p.campaign_id = c.id and p.placement = p_placement
    left join place on true
    where public.sponsor_flag('placements.' || p_placement)
      and c.status = 'approved' and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
      and (p.event_id is null or p.event_id = p_event)
      and (p.city_code is null or p.city_code = place.code)
      and (p.province_code is null or p.province_code = place.province_code)
      and (p.region_code is null or p.region_code = place.region_code)
      and (p.category is null or lower(p.category) = lower(p_category))
      and (not (p_placement = any (public.ad_sponsor_only_placements())) or c.kind = 'workshop_sponsor')
      and (p_placement not in ('event_meet_sponsors', 'kiosk_qr') or c.event_id = p_event)
  ),
  good as (select h.* from hits h where cardinality(public.ad_campaign_problems(h.id)) = 0)
  select h.id, h.kind, case h.kind when 'workshop_sponsor' then 'Workshop Sponsor' else 'Advertisement' end,
    h.headline, h.body, h.cta, h.destination_url, h.image_path, coalesce(h.image_alt, b.name), b.name, b.slug, s.category,
    b.city, b.province, s.title, k.label, k.map_url, h.rotation_policy = 'pinned'
  from good h
  join public.businesses b on b.id = h.business_id
  left join lateral (select * from public.ad_source(h.business_id, h.source_kind, h.source_ref) limit 1) s on true
  left join public.event_kiosks k on k.application_id = h.application_id and k.event_id = p_event
  order by (h.rotation_policy = 'pinned') desc,
    -ln(greatest(random(), 1e-9)) / (case when h.rotation_policy = 'equal' then 1 else h.rotation_weight end)
  limit least(greatest(coalesce(p_limit, 1), 1), 6);
$$;
revoke all on function public.campaign_cards(text, text, uuid, text, int) from public;
grant execute on function public.campaign_cards(text, text, uuid, text, int) to anon, authenticated, service_role;

-- 0046's ad_cards() keeps its name and columns but now reads through the same checks (image_url holds the picture's
-- file path, which the website turns into an address).
create or replace function public.ad_cards(p_placement text, p_city text default null, p_event uuid default null,
  p_category text default null, p_limit int default 1)
returns table (campaign_id uuid, label text, headline text, body text, cta text, destination_url text, image_url text,
  image_alt text, business_name text, business_slug text, business_city text, business_province text,
  kiosk_label text, kiosk_map_url text)
language sql stable security definer set search_path = public as $$
  select x.campaign_id, x.label, x.headline, x.body, x.cta, x.destination_url, x.image_path, x.image_alt, x.business_name,
    x.business_slug, x.business_city, x.business_province, x.kiosk_label, x.kiosk_map_url
  from public.campaign_cards(p_placement, p_city, p_event, p_category, p_limit) x;
$$;
revoke all on function public.ad_cards(text, text, uuid, text, int) from public;
grant execute on function public.ad_cards(text, text, uuid, text, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6d. Server only, hourly: pause shown campaigns that fail a check (listing, mini-website, product, picture or link no
--     longer public, sponsor no longer confirmed) and end campaigns whose end time passed. Returns how many changed.
-- ---------------------------------------------------------------------------
create or replace function public.campaign_health_sweep() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; pr text[]; reason text; paused int := 0; ended int := 0;
begin
  for r in select c.id, c.status from public.ad_campaigns c where c.status in ('approved', 'paused', 'submitted') for update skip locked loop
    pr := public.ad_campaign_problems(r.id);
    if 'ended' = any (pr) then
      update public.ad_campaigns set status = 'ended', updated_at = now() where id = r.id;
      perform public.ad_campaign_log(r.id, r.status, 'ended', 'end time passed');
      ended := ended + 1;
    elsif r.status = 'approved' and cardinality(pr) > 0 then
      reason := case
        when pr && array['business_not_public', 'source_unpublished', 'image_not_public', 'event_unpublished'] then 'asset_unpublished'
        when 'destination_not_allowed' = any (pr) then 'destination_invalid'
        when 'not_a_confirmed_sponsor' = any (pr) then 'sponsor_ended'
        else 'checks_failed' end;
      update public.ad_campaigns set status = 'paused', pause_reason = reason, paused_at = now(), updated_at = now() where id = r.id;
      perform public.ad_campaign_log(r.id, 'approved', 'paused', 'automatic: ' || array_to_string(pr, ', '));
      paused := paused + 1;
    end if;
  end loop;
  return jsonb_build_object('paused', paused, 'ended', ended);
end $$;
revoke all on function public.campaign_health_sweep() from public, anon, authenticated;
grant execute on function public.campaign_health_sweep() to service_role;

-- ---------------------------------------------------------------------------
-- 7. The 0046 browser-callable save / submit / review / pause functions skipped these checks, so the browser can no
--    longer call them (the website never used them). The undo file gives the permission back.
-- ---------------------------------------------------------------------------
revoke execute on function public.ad_campaign_save(uuid, uuid, text, text, text, text, uuid, text, text, text, uuid, timestamptz, timestamptz, jsonb) from authenticated;
revoke execute on function public.ad_campaign_submit(uuid) from authenticated;
revoke execute on function public.ad_campaign_review(uuid, text, text, text, int) from authenticated;
revoke execute on function public.ad_campaign_pause(uuid) from authenticated;
