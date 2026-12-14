-- Undo for 0051_ad_placements.sql. Run only if the owner asks to take Phase 7 back out, after turning every ad
-- placement OFF in Admin > Settings. Take a backup first. No data is touched: it puts back 0050's campaign_cards() and
-- ad_campaign_problems() exactly as they were and removes the two functions 0051 added.

begin;

revoke execute on function public.event_sponsor_credits(uuid) from anon, authenticated, service_role;
drop function if exists public.event_sponsor_credits(uuid);

-- 0050's campaign_cards(), as it was (it no longer calls campaign_cards_place).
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


-- 0050's ad_campaign_problems(), as it was.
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

revoke execute on function public.campaign_cards_place(text, text, text, uuid, text, int) from anon, authenticated, service_role;
drop function if exists public.campaign_cards_place(text, text, text, uuid, text, int);

commit;
