-- Workshop Pilot Phase 7 (guide step 07): ad placements without touching the shell. 13 Dec 2026.
-- PROPOSED: not applied to the live database. Apply BEFORE merging the pull request that uses it.
-- Additive only: no table, column or row is added, changed or removed. Three functions are replaced with the same
-- names, inputs and outputs, and two new read-only functions are added. Every placement switch stays OFF.
-- Take a backup before applying. Undo: supabase/rollback/0051_ad_placements_undo.sql.
-- Tests (local copy only): supabase/tests/0051-database-tests.sql.
--
-- REUSED (not rebuilt): ad_campaigns + ad_campaign_placements (0046/0050), ad_campaign_problems() (every check, on
-- every card served), the sponsor_pilot placement switches, sponsor_applications + the accepted sponsor offer
-- (ad_sponsor_offer, 0050), event_kiosks (booth number and map link), business_is_public() (the directory's own rule),
-- ph_cities (official city, province and region codes).
--
-- In this file:
--   1. ad_campaign_problems(): one fix. When counting a package's cities and provinces, a place with no area (Meet the
--      Sponsors, kiosk QR, the homepage) no longer counts as one. Before, a Community Sponsor with Meet the Sponsors plus
--      3 city pages was refused as "too many areas" (4 > 3). Everything else is exactly as in 0050.
--   2. campaign_cards_place(): the same cards as campaign_cards(), for a page about a whole region or province as well
--      as one city. A card shows only where the page's place is inside the area the card chose (a card for the City of
--      Imus shows on the Imus page, not on the whole CALABARZON page). The homepage has no place: a homepage Sponsor
--      Spotlight card shows there whatever areas it chose for its other places. campaign_cards() now calls it, with the
--      same results as before for a city or no place.
--   3. event_sponsor_credits(): the standard "Meet the Sponsors" credit on an event page. Every confirmed sponsor of the
--      event whose accepted offer names "Event page: Meet the Sponsors" for today is listed, with the business name, its
--      public FLAME PH page and its kiosk (booth number and map link) if one was given. It does not depend on cards or
--      rotation, so a sponsor is always credited even when their card is not shown. Public listing fields only.

-- ---------------------------------------------------------------------------
-- 1. Checks: a place with no area is not counted as an area.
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
        from public.ad_campaign_placements p where p.campaign_id = c.id
          -- 0051: a place with no area (Meet the Sponsors, kiosk QR, the homepage) is not an area.
          and (p.region_code is not null or p.province_code is not null or p.city_code is not null)) > pk.max_areas then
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
-- 2. Cards for a page about a city, a province or a whole region (or no place). Same checks, labels, order and
--    rotation as 0050's campaign_cards(): every check runs on every card served, paid ads never appear in sponsor-only
--    places, pinned (Featured Event Sponsor) cards come first and the rest rotate at random, weighted by their share.
--    p_level: 'city', 'province' or 'region'; anything else (or an unknown code) = a page with no place.
-- ---------------------------------------------------------------------------
create or replace function public.campaign_cards_place(p_placement text, p_level text default null, p_code text default null,
  p_event uuid default null, p_category text default null, p_limit int default 1)
returns table (campaign_id uuid, kind text, label text, headline text, body text, cta text, destination_url text,
  image_path text, image_alt text, business_name text, business_slug text, business_category text, business_city text,
  business_province text, source_title text, kiosk_label text, kiosk_map_url text, pinned boolean)
language sql stable security definer set search_path = public as $$
  with place as (
    select c.code as city, c.province_code as province, c.region_code as region from public.ph_cities c
    where p_level = 'city' and c.code = p_code
    union all
    select null, c.province_code, min(c.region_code) from public.ph_cities c
    where p_level = 'province' and c.province_code = p_code group by c.province_code
    union all
    select null, null, r.code from public.ph_regions r where p_level = 'region' and r.code = p_code
  ),
  hits as (
    select distinct on (c.id) c.*
    from public.ad_campaigns c
    join public.ad_campaign_placements p on p.campaign_id = c.id and p.placement = p_placement
    left join (select * from place limit 1) pl on true
    where public.sponsor_flag('placements.' || p_placement)
      and c.status = 'approved' and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
      and (p.event_id is null or p.event_id = p_event)
      -- The homepage is for the whole site: its spotlight ignores areas. Elsewhere the page's place must be inside the
      -- card's area (a region or province page never shows a card chosen for one city).
      and (p_placement = 'home_sponsor_spotlight' or (
            (p.city_code is null or p.city_code = pl.city)
        and (p.province_code is null or p.province_code = pl.province)
        and (p.region_code is null or p.region_code = pl.region)))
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
revoke all on function public.campaign_cards_place(text, text, text, uuid, text, int) from public;
grant execute on function public.campaign_cards_place(text, text, text, uuid, text, int) to anon, authenticated, service_role;

-- 0050's campaign_cards() keeps its name, inputs and outputs, and now reads through the function above.
create or replace function public.campaign_cards(p_placement text, p_city text default null, p_event uuid default null,
  p_category text default null, p_limit int default 1)
returns table (campaign_id uuid, kind text, label text, headline text, body text, cta text, destination_url text,
  image_path text, image_alt text, business_name text, business_slug text, business_category text, business_city text,
  business_province text, source_title text, kiosk_label text, kiosk_map_url text, pinned boolean)
language sql stable security definer set search_path = public as $$
  select * from public.campaign_cards_place(p_placement, case when p_city is not null then 'city' end, p_city, p_event, p_category, p_limit);
$$;
revoke all on function public.campaign_cards(text, text, uuid, text, int) from public;
grant execute on function public.campaign_cards(text, text, uuid, text, int) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Standard credit on an event page ("Meet the Sponsors"), separate from card rotation. Only while the event page
--    placement is switched on and the event is published; only confirmed (or delivered) sponsors of THIS event whose
--    accepted offer names the event page for today (Manila); only listings public on the directory. Featured first,
--    then Kiosk & Demo, then Community, then in the order they were confirmed. No contact details.
-- ---------------------------------------------------------------------------
create or replace function public.event_sponsor_credits(p_event uuid)
returns table (business_name text, business_slug text, business_city text, business_province text, tier text,
  kiosk_label text, kiosk_map_url text)
language sql stable security definer set search_path = public as $$
  select b.name, b.slug, b.city, b.province, o.tier, k.label, k.map_url
  from public.events e
  join public.sponsor_applications a on a.event_id = e.id and a.kind = 'event' and a.status in ('confirmed', 'delivered')
  join public.businesses b on b.id = a.business_id
  cross join lateral (select * from public.ad_sponsor_offer(a.id)) o
  left join public.event_kiosks k on k.application_id = a.id and k.event_id = e.id
  where e.id = p_event and e.published and e.status in ('scheduled', 'completed')
    and public.sponsor_flag('placements.event_meet_sponsors')
    and public.business_is_public(b.id)
    and o.id is not null
    and exists (
      select 1 from jsonb_array_elements(o.deliverables) d
      where coalesce(d->>'channel', d->>'placement') = 'event_meet_sponsors'
        and (coalesce(d->>'starts', '') !~ '^\d{4}-\d{2}-\d{2}$' or (d->>'starts')::date <= (now() at time zone 'Asia/Manila')::date)
        and (coalesce(d->>'ends', '') !~ '^\d{4}-\d{2}-\d{2}$' or (d->>'ends')::date >= (now() at time zone 'Asia/Manila')::date))
  order by case o.tier when 'featured' then 0 when 'kiosk_demo' then 1 else 2 end, a.confirmed_at nulls last, b.name
  limit 50;
$$;
revoke all on function public.event_sponsor_credits(uuid) from public;
grant execute on function public.event_sponsor_credits(uuid) to anon, authenticated, service_role;
