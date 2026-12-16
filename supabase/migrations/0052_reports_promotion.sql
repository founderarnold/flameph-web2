-- Workshop Pilot Phase 8 (guide step 08): reporting and ecosystem promotion handoff. 14 Dec 2026.
-- PROPOSED: not applied to the live database. Apply BEFORE merging the pull request that uses it.
-- Additive only: three new columns (empty) on ad_campaigns, two new tables (promo_deliverables, promo_deliverable_history),
-- one replaced function (ad_metric_record, same name, inputs and output, stricter) and new functions. No existing row is
-- changed or removed. Every switch stays OFF ("reports" and "public_feed" from 0046).
-- Take a backup before applying. Undo: supabase/rollback/0052_reports_promotion_undo.sql.
-- Tests (local copy only): supabase/tests/0052-database-tests.sql.
--
-- REUSED (not rebuilt): ad_metrics_daily + ad_metric_seen + ad_metric_purge (0046: numbers only, one row per campaign,
-- placement and Manila day, one-way duplicate guard kept 2 days), ad_campaign_report (0046: the owner's own numbers,
-- behind the "reports" switch), ad_campaigns + ad_campaign_placements + ad_campaign_problems (0050/0051: every check),
-- ad_campaign_history (0050), sponsor_applications + the accepted sponsor offer and its exact deliverables (0046/0049,
-- ad_sponsor_offer 0050), sponsor_covers() (coordinator scope), event_kiosks, business_is_public(), the "public_feed"
-- switch (0046, reserved for this step).
--
-- In this file:
--   1. ad_metric_record() counts only what can really be seen: an approved campaign, inside its dates, at a placement
--      the campaign has, while that placement is switched on. A kiosk QR scan counts only for a Workshop Sponsor card
--      with a kiosk QR place while kiosks are on. Views and clicks never count for kiosk QR, scans never for a page.
--   2. ad_report_totals(): admin report, totals per campaign and placement for a date range. Numbers only.
--   3. Ecosystem feed: an admin approves one campaign, by hand, for the read-only public feed that other FLAME PH sites
--      and the social media team can use. The approval is tied to the exact card text, picture, link and dates: any
--      change takes the card out of the feed until it is approved again. ad_public_feed() lists only approved, showing,
--      public cards while the "public_feed" switch is on. No owner, contact, attendee or number is in it.
--   4. Editorial checklist (promo_deliverables): one row per promised deliverable on the four websites (FLAMEPH.org,
--      MarketplacePH.com, NegosyoDepot.com, ManagersPizza.com), FLAME PH Facebook, Negosyo TV on YouTube or another named
--      channel. Promised rows come from the accepted offers of confirmed sponsors (never typed twice). Each row has a
--      deliverable owner (a person's name), a date, a manual content approval (admins), and an evidence link.
--      Promised -> Scheduled (needs owner, date and approval) -> Delivered (needs the evidence link and date); Cancelled
--      needs a reason. Nothing is ever published automatically: the website only keeps the list.
--   5. Kiosk QR: ad_kiosk_qr_target() tells the website's server where a kiosk QR code should send people.

-- ---------------------------------------------------------------------------
-- 1. Count only what can really be seen (same name, inputs and output as 0046).
-- ---------------------------------------------------------------------------
create or replace function public.ad_metric_record(p_campaign uuid, p_placement text, p_kind text, p_fingerprint text)
returns boolean language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Manila')::date; fresh int; c record;
begin
  if p_kind not in ('view', 'click', 'qr_scan') or not (p_placement = any (public.ad_placement_keys()))
     or p_fingerprint is null or char_length(p_fingerprint) not between 16 and 128 then raise exception 'bad_input'; end if;
  -- A scan is only ever a kiosk QR scan; a view or click is only ever on a page.
  if (p_kind = 'qr_scan') <> (p_placement = 'kiosk_qr') then return false; end if;
  select * into c from public.ad_campaigns where id = p_campaign;
  if c.id is null or c.status <> 'approved' or (c.starts_at is not null and c.starts_at > now())
     or (c.ends_at is not null and c.ends_at <= now()) then return false; end if;
  if not exists (select 1 from public.ad_campaign_placements p where p.campaign_id = c.id and p.placement = p_placement) then return false; end if;
  if p_placement = 'kiosk_qr' then
    if c.kind <> 'workshop_sponsor' or not public.sponsor_flag('kiosks') then return false; end if;
  elsif not public.sponsor_flag('placements.' || p_placement) then return false;
  end if;
  insert into public.ad_metric_seen (fingerprint, seen_on) values (p_fingerprint, today) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 0 then return false; end if;
  insert into public.ad_metrics_daily (campaign_id, placement, day, views, clicks, qr_scans)
  values (p_campaign, p_placement, today, (p_kind = 'view')::int, (p_kind = 'click')::int, (p_kind = 'qr_scan')::int)
  on conflict (campaign_id, placement, day) do update set
    views = ad_metrics_daily.views + excluded.views, clicks = ad_metrics_daily.clicks + excluded.clicks,
    qr_scans = ad_metrics_daily.qr_scans + excluded.qr_scans;
  return true;
end $$;
revoke all on function public.ad_metric_record(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ad_metric_record(uuid, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Admin report: totals per campaign and placement for a date range (Manila days). Numbers only.
-- ---------------------------------------------------------------------------
create or replace function public.ad_report_totals(p_from date, p_to date)
returns table (campaign_id uuid, kind text, label text, status text, headline text, business_name text, placement text,
  views bigint, clicks bigint, qr_scans bigint, days int, first_day date, last_day date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'bad_date'; end if;
  return query
    select c.id, c.kind, case c.kind when 'workshop_sponsor' then 'Workshop Sponsor' else 'Advertisement' end, c.status,
      c.headline, b.name, m.placement, sum(m.views)::bigint, sum(m.clicks)::bigint, sum(m.qr_scans)::bigint,
      count(*)::int, min(m.day), max(m.day)
    from public.ad_metrics_daily m
    join public.ad_campaigns c on c.id = m.campaign_id
    join public.businesses b on b.id = c.business_id
    where m.day between p_from and p_to
    group by c.id, c.kind, c.status, c.headline, b.name, m.placement
    order by b.name, c.headline, m.placement
    limit 2000;
end $$;
revoke all on function public.ad_report_totals(date, date) from public, anon;
grant execute on function public.ad_report_totals(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Ecosystem feed: manual approval, tied to the exact card.
-- ---------------------------------------------------------------------------
alter table public.ad_campaigns
  add column if not exists feed_approved_at timestamptz,
  add column if not exists feed_approved_by uuid references auth.users(id) on delete set null,
  add column if not exists feed_approved_hash text;

-- The card as the public sees it. Any change to these = a different card that needs a new feed approval.
create or replace function public.ad_feed_hash(p_campaign uuid) returns text
language sql stable security definer set search_path = public as $$
  select md5(concat_ws('|', c.kind, c.business_id, c.event_id, c.headline, c.body, c.cta, c.destination_url, c.image_path,
                       c.image_alt, c.source_kind, c.source_ref, c.starts_at, c.ends_at))
  from public.ad_campaigns c where c.id = p_campaign;
$$;
revoke all on function public.ad_feed_hash(uuid) from public, anon, authenticated;

-- Admins only. p_on = true: share this exact card in the feed; false: take it out.
create or replace function public.ad_feed_approve(p_campaign uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into c from public.ad_campaigns where id = p_campaign for update;
  if c.id is null then raise exception 'not_found'; end if;
  if coalesce(p_on, false) then
    if c.status <> 'approved' then raise exception 'bad_status'; end if;
    if cardinality(public.ad_campaign_problems(c.id)) > 0 then raise exception 'checks_failed'; end if;
    update public.ad_campaigns set feed_approved_at = now(), feed_approved_by = auth.uid(), feed_approved_hash = public.ad_feed_hash(c.id)
    where id = c.id;
    insert into public.ad_campaign_history (campaign_id, from_status, to_status, actor_id, note)
    values (c.id, c.status, c.status, auth.uid(), 'Shared in the FLAME PH ecosystem feed');
  else
    update public.ad_campaigns set feed_approved_at = null, feed_approved_by = null, feed_approved_hash = null where id = c.id;
    insert into public.ad_campaign_history (campaign_id, from_status, to_status, actor_id, note)
    values (c.id, c.status, c.status, auth.uid(), 'Taken out of the FLAME PH ecosystem feed');
  end if;
end $$;
revoke all on function public.ad_feed_approve(uuid, boolean) from public, anon;
grant execute on function public.ad_feed_approve(uuid, boolean) to authenticated;

-- Is this campaign in the feed right now? (approved for the feed, card unchanged since, and showing). Admin screens.
create or replace function public.ad_feed_state(p_campaign uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c record;
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into c from public.ad_campaigns where id = p_campaign;
  if c.id is null then return null; end if;
  return jsonb_build_object(
    'approved_at', c.feed_approved_at,
    'changed_since', c.feed_approved_hash is not null and c.feed_approved_hash is distinct from public.ad_feed_hash(c.id),
    'in_feed', c.feed_approved_hash is not null and c.feed_approved_hash = public.ad_feed_hash(c.id) and c.status = 'approved'
               and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
               and cardinality(public.ad_campaign_problems(c.id)) = 0,
    'switch_on', public.sponsor_flag('public_feed'));
end $$;
revoke all on function public.ad_feed_state(uuid) from public, anon;
grant execute on function public.ad_feed_state(uuid) to authenticated;

-- The public feed. Only while the "public_feed" switch is on. Only public card fields; never an owner, contact,
-- attendee, kiosk assignment detail beyond what the event page already shows, or any number.
create or replace function public.ad_public_feed()
returns table (campaign_id uuid, kind text, label text, headline text, body text, cta text, destination_url text,
  image_path text, image_alt text, business_name text, business_slug text, business_category text, business_city text,
  business_province text, event_title text, event_slug text, event_starts_at timestamptz, event_city text,
  placements text[], starts_at timestamptz, ends_at timestamptz, approved_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, case c.kind when 'workshop_sponsor' then 'Workshop Sponsor' else 'Advertisement' end,
    c.headline, c.body, c.cta, c.destination_url, c.image_path, coalesce(c.image_alt, b.name), b.name, b.slug, s.category,
    b.city, b.province,
    case when c.kind = 'workshop_sponsor' and e.published then e.title end,
    case when c.kind = 'workshop_sponsor' and e.published then e.slug end,
    case when c.kind = 'workshop_sponsor' and e.published then e.starts_at end,
    case when c.kind = 'workshop_sponsor' and e.published then e.city end,
    (select array_agg(distinct p.placement order by p.placement) from public.ad_campaign_placements p where p.campaign_id = c.id),
    c.starts_at, c.ends_at, c.feed_approved_at
  from public.ad_campaigns c
  join public.businesses b on b.id = c.business_id
  left join public.events e on e.id = c.event_id
  left join lateral (select * from public.ad_source(c.business_id, c.source_kind, c.source_ref) limit 1) s on true
  where public.sponsor_flag('public_feed')
    and c.status = 'approved' and c.feed_approved_hash is not null and c.feed_approved_hash = public.ad_feed_hash(c.id)
    and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
    and public.business_is_public(b.id)
    and cardinality(public.ad_campaign_problems(c.id)) = 0
  order by (c.kind = 'workshop_sponsor') desc, c.feed_approved_at desc
  limit 100;
$$;
revoke all on function public.ad_public_feed() from public;
grant execute on function public.ad_public_feed() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Editorial checklist. Promised -> Scheduled -> Delivered (or Cancelled). Functions only; no direct table access.
-- ---------------------------------------------------------------------------
create or replace function public.promo_channel_keys() returns text[]
language sql immutable as $$
  select array['event_meet_sponsors', 'home_sponsor_spotlight', 'chapter_locality', 'events_list_block', 'kiosk',
               'marketplaceph', 'negosyodepot', 'managerspizza', 'facebook', 'negosyo_tv', 'other'];
$$;

create table if not exists public.promo_deliverables (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.sponsor_applications(id) on delete cascade,
  campaign_id uuid references public.ad_campaigns(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  offer_id uuid references public.sponsor_offers(id) on delete set null,
  offer_item int check (offer_item is null or offer_item between 0 and 29),
  source text not null check (source in ('offer', 'manual')),
  channel text not null check (channel = any (public.promo_channel_keys())),
  channel_name text check (char_length(channel_name) between 2 and 60),
  what text not null check (char_length(what) between 2 and 200),
  window_starts date,
  window_ends date,
  status text not null default 'promised' check (status in ('promised', 'scheduled', 'delivered', 'cancelled')),
  owner_name text check (char_length(owner_name) between 2 and 80),
  scheduled_for date,
  content_approved_at timestamptz,
  content_approved_by uuid references auth.users(id) on delete set null,
  delivered_on date,
  evidence_url text check (evidence_url is null or (evidence_url ~ '^https://[^[:space:]]+$' and char_length(evidence_url) <= 500)),
  note text check (char_length(note) <= 1000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (application_id is not null or campaign_id is not null),
  check (channel <> 'other' or channel_name is not null),
  check (window_ends is null or window_starts is null or window_ends >= window_starts),
  check (source <> 'offer' or (offer_id is not null and offer_item is not null)),
  -- Nothing is scheduled without a person, a date and a manual approval; nothing is delivered without evidence.
  check (status not in ('scheduled', 'delivered') or (owner_name is not null and content_approved_at is not null)),
  check (status <> 'scheduled' or scheduled_for is not null),
  check (status <> 'delivered' or (delivered_on is not null and evidence_url is not null)),
  check (status <> 'cancelled' or note is not null)
);
-- One checklist row per item of an accepted offer: bringing items in twice never makes duplicates.
create unique index if not exists promo_deliverables_offer_item on public.promo_deliverables (offer_id, offer_item) where offer_id is not null;
create index if not exists promo_deliverables_status on public.promo_deliverables (status, scheduled_for);
create index if not exists promo_deliverables_app on public.promo_deliverables (application_id);
alter table public.promo_deliverables enable row level security;
revoke all on public.promo_deliverables from anon, authenticated;

create table if not exists public.promo_deliverable_history (
  id bigserial primary key,
  deliverable_id uuid not null references public.promo_deliverables(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_id uuid references auth.users(id) on delete set null,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists promo_deliverable_history_item on public.promo_deliverable_history (deliverable_id, created_at);
alter table public.promo_deliverable_history enable row level security;
revoke all on public.promo_deliverable_history from anon, authenticated;

-- History is append-only, for everyone including the server key.
create or replace function public.promo_history_append_only() returns trigger language plpgsql as $$
begin raise exception 'append_only'; end $$;
drop trigger if exists promo_deliverable_history_append_only on public.promo_deliverable_history;
create trigger promo_deliverable_history_append_only before update or delete on public.promo_deliverable_history
  for each row execute function public.promo_history_append_only();

-- Who may work on a checklist row: admins all; chapter leaders the sponsors in their scope. Paid ad rows: admins only.
create or replace function public.promo_covers(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.promo_deliverables d where d.id = p_id and d.application_id is not null and public.sponsor_covers(d.application_id));
$$;
revoke all on function public.promo_covers(uuid) from public, anon;
grant execute on function public.promo_covers(uuid) to authenticated;

create or replace function public.promo_log(p_id uuid, p_from text, p_to text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into public.promo_deliverable_history (deliverable_id, from_status, to_status, actor_id, note)
  values (p_id, p_from, p_to, auth.uid(), left(p_note, 1000));
$$;
revoke all on function public.promo_log(uuid, text, text, text) from public, anon, authenticated;

-- Bring in every promised item from the accepted offer of each confirmed (or delivered) sponsor in my scope.
-- Safe to press again: an item already brought in is skipped. Returns how many new rows were added.
create or replace function public.promo_sync_offers() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; k text;
begin
  if auth.uid() is null or not (public.is_admin() or public.has_role(array['chapter_leader'])) then raise exception 'not_allowed'; end if;
  for r in
    select a.id as app, a.business_id, o.id as offer, (x.ord - 1)::int as item, x.d
    from public.sponsor_applications a
    cross join lateral (select * from public.ad_sponsor_offer(a.id)) o
    cross join lateral jsonb_array_elements(o.deliverables) with ordinality x(d, ord)
    where a.status in ('confirmed', 'delivered') and o.id is not null and public.sponsor_covers(a.id) and x.ord <= 30
      and jsonb_typeof(x.d) = 'object'
  loop
    k := coalesce(r.d->>'channel', r.d->>'placement', 'other');
    if not (k = any (public.promo_channel_keys())) then k := 'other'; end if;
    insert into public.promo_deliverables (application_id, business_id, offer_id, offer_item, source, channel, channel_name, what,
      window_starts, window_ends, created_by)
    values (r.app, r.business_id, r.offer, r.item, 'offer', k,
      case when k = 'other' then left(coalesce(nullif(btrim(coalesce(r.d->>'channel_name', '')), ''), 'Other channel'), 60) end,
      left(coalesce(nullif(btrim(coalesce(r.d->>'what', '')), ''), 'As written in the offer'), 200),
      case when coalesce(r.d->>'starts', '') ~ '^\d{4}-\d{2}-\d{2}$' then (r.d->>'starts')::date end,
      case when coalesce(r.d->>'ends', '') ~ '^\d{4}-\d{2}-\d{2}$' and (coalesce(r.d->>'starts', '') !~ '^\d{4}-\d{2}-\d{2}$'
                or (r.d->>'ends')::date >= (r.d->>'starts')::date) then (r.d->>'ends')::date end,
      auth.uid())
    on conflict (offer_id, offer_item) where offer_id is not null do nothing;
    if found then
      n := n + 1;
      perform public.promo_log((select id from public.promo_deliverables where offer_id = r.offer and offer_item = r.item), null, 'promised', 'From the accepted offer');
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.promo_sync_offers() from public, anon;
grant execute on function public.promo_sync_offers() to authenticated;

-- Add one item by hand (admins): an extra item for a sponsor, or a paid advertiser's item. Starts as Promised.
create or replace function public.promo_add(p_app uuid, p_campaign uuid, p_channel text, p_channel_name text, p_what text,
  p_starts date default null, p_ends date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare biz uuid; nid uuid;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  if (p_app is null) = (p_campaign is null) then raise exception 'bad_input'; end if;
  if not (p_channel = any (public.promo_channel_keys())) or char_length(btrim(coalesce(p_what, ''))) < 2 then raise exception 'bad_input'; end if;
  if p_app is not null then
    select business_id into biz from public.sponsor_applications where id = p_app and status in ('confirmed', 'delivered');
  else
    select business_id into biz from public.ad_campaigns where id = p_campaign and status in ('approved', 'paused', 'ended');
  end if;
  if biz is null then raise exception 'bad_status'; end if;
  insert into public.promo_deliverables (application_id, campaign_id, business_id, source, channel, channel_name, what, window_starts, window_ends, created_by)
  values (p_app, p_campaign, biz, 'manual', p_channel,
    case when p_channel = 'other' then nullif(left(btrim(coalesce(p_channel_name, '')), 60), '') end,
    left(btrim(p_what), 200), p_starts, case when p_ends is not null and p_starts is not null and p_ends < p_starts then p_starts else p_ends end, auth.uid())
  returning id into nid;
  perform public.promo_log(nid, null, 'promised', 'Added by hand');
  return nid;
end $$;
revoke all on function public.promo_add(uuid, uuid, text, text, text, date, date) from public, anon;
grant execute on function public.promo_add(uuid, uuid, text, text, text, date, date) to authenticated;

-- Plan an item: who does it (a person's name), on what date, and a note. Coordinators in scope. A planned item that
-- was already approved keeps its approval only while the plan stays the same; changing the person or date of a
-- Scheduled item is allowed (it stays Scheduled).
create or replace function public.promo_plan(p_id uuid, p_owner_name text, p_scheduled_for date, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  if auth.uid() is null or not public.promo_covers(p_id) then raise exception 'not_allowed'; end if;
  select * into d from public.promo_deliverables where id = p_id for update;
  if d.id is null then raise exception 'not_found'; end if;
  if d.status not in ('promised', 'scheduled') then raise exception 'bad_status'; end if;
  if d.status = 'scheduled' and (nullif(btrim(coalesce(p_owner_name, '')), '') is null or p_scheduled_for is null) then raise exception 'bad_input'; end if;
  update public.promo_deliverables set owner_name = nullif(left(btrim(coalesce(p_owner_name, '')), 80), ''),
    scheduled_for = p_scheduled_for, note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 1000), ''), note), updated_at = now()
  where id = p_id;
  perform public.promo_log(p_id, d.status, d.status, 'Plan: ' || coalesce(nullif(btrim(coalesce(p_owner_name, '')), ''), 'no owner') || ', ' || coalesce(p_scheduled_for::text, 'no date'));
end $$;
revoke all on function public.promo_plan(uuid, text, date, text) from public, anon;
grant execute on function public.promo_plan(uuid, text, date, text) to authenticated;

-- Manual content approval (admins only). Approving never publishes anything; the deliverable owner posts by hand.
create or replace function public.promo_approve(p_id uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'not_allowed'; end if;
  select * into d from public.promo_deliverables where id = p_id for update;
  if d.id is null then raise exception 'not_found'; end if;
  if d.status <> 'promised' then raise exception 'bad_status'; end if;
  update public.promo_deliverables set content_approved_at = case when p_on then now() end,
    content_approved_by = case when p_on then auth.uid() end, updated_at = now() where id = p_id;
  perform public.promo_log(p_id, d.status, d.status, case when p_on then 'Content approved' else 'Approval removed' end);
end $$;
revoke all on function public.promo_approve(uuid, boolean) from public, anon;
grant execute on function public.promo_approve(uuid, boolean) to authenticated;

-- Move an item along. scheduled: needs owner, date and approval. delivered: needs the evidence link and date.
-- promised (from scheduled): take it off the schedule. cancelled: admins only, with a reason. Delivered and Cancelled
-- are final.
create or replace function public.promo_set_status(p_id uuid, p_status text, p_delivered_on date default null,
  p_evidence_url text default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare d record; ev text := nullif(btrim(coalesce(p_evidence_url, '')), ''); nt text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  if auth.uid() is null or not public.promo_covers(p_id) then raise exception 'not_allowed'; end if;
  select * into d from public.promo_deliverables where id = p_id for update;
  if d.id is null then raise exception 'not_found'; end if;
  if d.status in ('delivered', 'cancelled') then raise exception 'bad_status'; end if;
  if p_status = 'scheduled' then
    if d.status <> 'promised' then raise exception 'bad_status'; end if;
    if d.owner_name is null or d.scheduled_for is null then raise exception 'needs_plan'; end if;
    if d.content_approved_at is null then raise exception 'needs_approval'; end if;
  elsif p_status = 'delivered' then
    if d.status <> 'scheduled' then raise exception 'bad_status'; end if;
    if ev is null or ev !~ '^https://[^[:space:]]+$' or char_length(ev) > 500 then raise exception 'needs_evidence'; end if;
    if p_delivered_on is null or p_delivered_on > (now() at time zone 'Asia/Manila')::date then raise exception 'bad_date'; end if;
  elsif p_status = 'promised' then
    if d.status <> 'scheduled' then raise exception 'bad_status'; end if;
  elsif p_status = 'cancelled' then
    if not public.is_admin() then raise exception 'not_allowed'; end if;
    if nt is null then raise exception 'needs_reason'; end if;
  else
    raise exception 'bad_input';
  end if;
  update public.promo_deliverables set status = p_status,
    delivered_on = case when p_status = 'delivered' then p_delivered_on else delivered_on end,
    evidence_url = case when p_status = 'delivered' then ev else evidence_url end,
    note = coalesce(nt, note), updated_at = now()
  where id = p_id;
  perform public.promo_log(p_id, d.status, p_status, coalesce(nt, case when p_status = 'delivered' then ev end));
end $$;
revoke all on function public.promo_set_status(uuid, text, date, text, text) from public, anon;
grant execute on function public.promo_set_status(uuid, text, date, text, text) to authenticated;

-- The checklist for coordinators (scope as above). Business and event names only; no contacts, no attendees.
create or replace function public.promo_list(p_status text default null, p_channel text default null)
returns table (id uuid, application_id uuid, campaign_id uuid, business_name text, business_slug text, kind text, tier text,
  event_title text, event_starts_at timestamptz, source text, channel text, channel_name text, what text, window_starts date,
  window_ends date, status text, owner_name text, scheduled_for date, content_approved_at timestamptz, delivered_on date,
  evidence_url text, note text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.has_role(array['chapter_leader'])) then raise exception 'not_allowed'; end if;
  return query
    select d.id, d.application_id, d.campaign_id, b.name, b.slug,
      case when d.application_id is not null then 'workshop_sponsor' else c.kind end, o.tier,
      e.title, e.starts_at, d.source, d.channel, d.channel_name, d.what, d.window_starts, d.window_ends, d.status,
      d.owner_name, d.scheduled_for, d.content_approved_at, d.delivered_on, d.evidence_url, d.note, d.updated_at
    from public.promo_deliverables d
    join public.businesses b on b.id = d.business_id
    left join public.sponsor_applications a on a.id = d.application_id
    left join public.sponsor_offers o on o.id = d.offer_id
    left join public.ad_campaigns c on c.id = d.campaign_id
    left join public.events e on e.id = coalesce(a.event_id, c.event_id)
    where (p_status is null or d.status = p_status) and (p_channel is null or d.channel = p_channel)
      and (public.is_admin() or (d.application_id is not null and public.sponsor_covers(d.application_id)))
    order by case d.status when 'promised' then 0 when 'scheduled' then 1 when 'delivered' then 2 else 3 end,
      coalesce(d.scheduled_for, d.window_starts, e.starts_at::date) nulls last, b.name, d.channel
    limit 1000;
end $$;
revoke all on function public.promo_list(text, text) from public, anon;
grant execute on function public.promo_list(text, text) to authenticated;

-- One item's history, for coordinators in scope.
create or replace function public.promo_history(p_id uuid)
returns table (from_status text, to_status text, actor_name text, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.promo_covers(p_id) then raise exception 'not_allowed'; end if;
  return query select h.from_status, h.to_status, p.full_name, h.note, h.created_at
    from public.promo_deliverable_history h left join public.profiles p on p.id = h.actor_id
    where h.deliverable_id = p_id order by h.created_at, h.id;
end $$;
revoke all on function public.promo_history(uuid) from public, anon;
grant execute on function public.promo_history(uuid) to authenticated;

-- The sponsor's own recap: what was promised, what is scheduled (with its date) and what was delivered (with its
-- evidence link). Behind the "reports" switch for the sponsor; coordinators in scope always. The deliverable owner's
-- name and internal notes stay with the FLAME PH team.
create or replace function public.sponsor_promo_recap(p_app uuid)
returns table (channel text, channel_name text, what text, window_starts date, window_ends date, status text,
  scheduled_for date, delivered_on date, evidence_url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  if not public.sponsor_covers(p_app) then
    if not exists (select 1 from public.sponsor_applications a where a.id = p_app and a.applicant_id = auth.uid()) then raise exception 'not_allowed'; end if;
    if not public.sponsor_flag('reports') then raise exception 'reports_off'; end if;
  end if;
  return query select d.channel, d.channel_name, d.what, d.window_starts, d.window_ends, d.status,
      case when d.status = 'scheduled' then d.scheduled_for end, d.delivered_on,
      case when d.status = 'delivered' then d.evidence_url end
    from public.promo_deliverables d where d.application_id = p_app and d.status <> 'cancelled'
    order by case d.status when 'delivered' then 2 when 'scheduled' then 1 else 0 end, d.offer_item nulls last, d.created_at;
end $$;
revoke all on function public.sponsor_promo_recap(uuid) from public, anon;
grant execute on function public.sponsor_promo_recap(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Kiosk QR: where a printed QR code at a booth sends people. The website's server only.
--    ok = the card may be used now (approved, inside its dates, a kiosk QR place, every check passes, kiosks on);
--    otherwise the server sends people to the business's public FLAME PH page (if still public) and counts nothing.
-- ---------------------------------------------------------------------------
create or replace function public.ad_kiosk_qr_target(p_campaign uuid)
returns table (ok boolean, destination_url text, business_slug text)
language sql stable security definer set search_path = public as $$
  select (c.kind = 'workshop_sponsor' and c.status = 'approved' and public.sponsor_flag('kiosks')
          and (c.starts_at is null or c.starts_at <= now()) and (c.ends_at is null or c.ends_at > now())
          and exists (select 1 from public.ad_campaign_placements p where p.campaign_id = c.id and p.placement = 'kiosk_qr')
          and cardinality(public.ad_campaign_problems(c.id)) = 0),
    c.destination_url,
    case when public.business_is_public(c.business_id) then b.slug end
  from public.ad_campaigns c join public.businesses b on b.id = c.business_id
  where c.id = p_campaign;
$$;
revoke all on function public.ad_kiosk_qr_target(uuid) from public, anon, authenticated;
grant execute on function public.ad_kiosk_qr_target(uuid) to service_role;

-- Does this campaign have a kiosk QR place? (owner or admin; used to show the printable code)
create or replace function public.ad_has_kiosk_qr(p_campaign uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ad_campaigns c join public.ad_campaign_placements p on p.campaign_id = c.id
                 where c.id = p_campaign and p.placement = 'kiosk_qr' and c.kind = 'workshop_sponsor'
                   and (c.owner_id = auth.uid() or public.is_admin()));
$$;
revoke all on function public.ad_has_kiosk_qr(uuid) from public, anon;
grant execute on function public.ad_has_kiosk_qr(uuid) to authenticated;
