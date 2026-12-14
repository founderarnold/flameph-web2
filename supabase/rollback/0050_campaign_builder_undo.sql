-- Undo for 0050_campaign_builder.sql. Run only if the owner asks to take Phase 6 back out, after turning the
-- "campaigns" switch and every ad placement OFF in Admin > Settings. Take a backup first.
-- It removes the Phase 6 functions, triggers, history and packages, puts the 0046 ad_cards() back, and gives the 0046
-- save / submit / review / pause functions back to signed-in members. The new columns on ad_campaigns are KEPT (no
-- campaign data is dropped); they are harmless to the 0046 functions.

begin;

revoke execute on function public.campaign_cards(text, text, uuid, text, int) from anon, authenticated, service_role;

-- 0046's ad_cards(), as it was.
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

drop function if exists public.campaign_cards(text, text, uuid, text, int);
drop function if exists public.campaign_health_sweep();
drop function if exists public.campaign_review(uuid, text, text, text, int, text);
drop function if exists public.campaign_admin_list(text);
drop function if exists public.campaign_detail(uuid);
drop function if exists public.campaign_mine();
drop function if exists public.campaign_resume(uuid);
drop function if exists public.campaign_pause(uuid, text);
drop function if exists public.campaign_submit(uuid);
drop function if exists public.campaign_save(uuid, jsonb, uuid);
drop function if exists public.campaign_builder_options();
drop function if exists public.ad_campaign_problems(uuid);
drop function if exists public.ad_sponsor_offer(uuid);
drop function if exists public.ad_source(uuid, text, text);
drop function if exists public.ad_business_images(uuid);
drop function if exists public.ad_business_destinations(uuid);

drop trigger if exists ad_campaign_placements_guard on public.ad_campaign_placements;
drop function if exists public.ad_campaign_placements_guard();
drop trigger if exists ad_campaigns_lock on public.ad_campaigns;
drop function if exists public.ad_campaigns_lock();

drop function if exists public.ad_campaign_log(uuid, text, text, text);
drop table if exists public.ad_campaign_history;
alter table public.ad_campaigns drop constraint if exists ad_campaigns_requested_package_fkey;
drop table if exists public.ad_packages;
alter table public.ad_campaigns drop constraint if exists ad_campaigns_pinned_sponsor_only;
drop function if exists public.ad_sponsor_only_placements();

grant execute on function public.ad_campaign_save(uuid, uuid, text, text, text, text, uuid, text, text, text, uuid, timestamptz, timestamptz, jsonb) to authenticated;
grant execute on function public.ad_campaign_submit(uuid) to authenticated;
grant execute on function public.ad_campaign_review(uuid, text, text, text, int) to authenticated;
grant execute on function public.ad_campaign_pause(uuid) to authenticated;

commit;
