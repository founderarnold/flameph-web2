-- 0063: Share and earn (FLAME Earn plan v3.0, owner approved 22 Dec 2026). PROPOSED: not applied to any live database.
--
-- What it does: a member on a paying tier (Starter, Micro, Neo, Pro, Champion) gets a monthly award ALLOWANCE. They give
-- part of it to a campaign for their own published business. Any confirmed member can share the campaign's link. FLAME PH
-- (never the sponsor) adds points to the sharer's ONE existing points balance when:
--   * a verified visit: a different confirmed member, signed in to FLAME PH, opens the link (once per person per campaign
--     per week, Monday to Sunday Philippine time), or
--   * a completed sale: MarketplacePH reports a completed order that came through the link (sale-reward campaigns are
--     MarketplacePH only, because only its orders record disputes).
-- Points start PENDING ("reserved"), are not counted in the balance, and are approved after a hold (visits 2 days, sales
-- 14 days after the order is completed, the same as MarketplacePH's dispute window), unless voided first. The sponsor's own points are never touched; the allowance is
-- campaign capacity, not points, money or a wallet. No transfer, purchase or top-up exists anywhere.
--
-- Same single points balance as 0059/0061: every reward is one row in ecosystem_point_events (client 'share'), and
-- member_points() already counts only rows with status 'counted'. Pending rows are kept beside it, never added to it.
--
-- Additive only. No row is deleted and no existing value is changed.
--   1. ecosystem_point_events: client 'share', types share_visit/share_sale, status 'pending', and four new columns
--      (campaign_id, ready_at, approved_at, reason).
--   2. share_campaigns, share_links (one reusable link per member and campaign), share_daily (distinct campaigns shared per
--      member per Manila day, default limit 5), share_visits (who visited, for the weekly rule; FLAME PH staff only).
--   3. Functions, server key only: share_allowance, share_campaign_create, share_campaign_set, share_campaign_review,
--      share_link, share_visit, share_sale, share_void, share_release. Read: share_discover (anyone), share_campaign_totals.
--   4. settings 'share_earn': OFF, with the proposed tier allowances, daily limit and holds (all changeable by an admin).
--   5. Notices: member_notifications kind 'reward', and rewards_push / rewards_email in notification_prefs.
--   6. ecosystem_access_log purposes 'share_offers' and 'share_sale'.
--
-- Undo: supabase/rollback/0063_share_and_earn_undo.sql. Tests (local copy only): supabase/tests/0063-database-tests.sql.

begin;

-- 2a. Campaigns (created first so the ledger can point at them).
create table if not exists public.share_campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  site text not null check (site in ('flameph', 'marketplaceph', 'negosyodepot', 'managerspizza')),
  title text not null check (char_length(title) between 4 and 80),
  blurb text not null check (char_length(blurb) between 10 and 200),
  dest_url text not null check (char_length(dest_url) <= 500 and dest_url !~ '[\s"''<>]'),
  visit_points int not null default 0 check (visit_points between 0 and 5),
  sale_points int not null default 0 check (sale_points between 0 and 100),
  allocation int not null check (allocation between 10 and 1000000),
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  status text not null default 'submitted' check (status in ('submitted', 'active', 'paused', 'ended', 'rejected')),
  sponsor_device text check (sponsor_device is null or sponsor_device ~ '^[0-9a-f]{64}$'),
  review_note text check (review_note is null or char_length(review_note) <= 300),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint share_campaigns_reward check (visit_points > 0 or sale_points > 0),
  constraint share_campaigns_sale_site check (sale_points = 0 or (site = 'marketplaceph' and sale_points > visit_points)),
  constraint share_campaigns_url_site check (
       (site = 'flameph' and dest_url ~ '^https://(www\.)?flameph\.org/')
    or (site = 'marketplaceph' and dest_url ~ '^https://(www\.)?marketplaceph\.com/')
    or (site = 'negosyodepot' and dest_url ~ '^https://(www\.)?negosyodepot\.com/')
    or (site = 'managerspizza' and dest_url ~ '^https://(www\.)?managerspizza\.com/'))
);
create index if not exists share_campaigns_sponsor on public.share_campaigns (sponsor_id, period);
create index if not exists share_campaigns_live on public.share_campaigns (status, site);
alter table public.share_campaigns enable row level security;
drop policy if exists share_campaigns_read on public.share_campaigns;
-- Live and past campaigns are public facts (what is offered); a sponsor also sees their own submitted or rejected ones.
create policy share_campaigns_read on public.share_campaigns for select
  using (status in ('active', 'paused', 'ended') or sponsor_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.share_campaigns from anon, authenticated;
grant select on public.share_campaigns to authenticated;

-- 1. The one ledger learns about Share and earn.
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_client_check;
alter table public.ecosystem_point_events add constraint ecosystem_point_events_client_check
  check (client in ('negosyodepot', 'flameph', 'share'));
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_event_type_check;
alter table public.ecosystem_point_events add constraint ecosystem_point_events_event_type_check
  check (event_type in ('first_listing_approved', 'profile_complete', 'quote_answered_fast', 'deal_confirmed', 'deal_review',
                        'referral_first_listing',
                        'member_profile_complete', 'business_listed', 'mph_store_opened', 'mph_first_product',
                        'friend_added', 'follower_gained', 'following', 'post_created', 'post_media', 'story_shared',
                        'group_buy_posted', 'reaction_given', 'comment_given', 'post_shared', 'reaction_received',
                        'share_visit', 'share_sale'));
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_status_check;
alter table public.ecosystem_point_events add constraint ecosystem_point_events_status_check
  check (status in ('counted', 'capped', 'voided', 'pending'));
-- 0059's unnamed rule "counted has points, capped has none" now also allows pending rows (which hold their points).
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_check;
alter table public.ecosystem_point_events drop constraint if exists ecosystem_point_events_points_state;
alter table public.ecosystem_point_events add constraint ecosystem_point_events_points_state
  check ((status = 'counted') = (points > 0) or status in ('voided', 'pending'));
alter table public.ecosystem_point_events add column if not exists campaign_id uuid references public.share_campaigns(id) on delete set null;
alter table public.ecosystem_point_events add column if not exists ready_at timestamptz;
alter table public.ecosystem_point_events add column if not exists approved_at timestamptz;
alter table public.ecosystem_point_events add column if not exists reason text check (reason is null or char_length(reason) <= 120);
create index if not exists ecosystem_point_events_pending on public.ecosystem_point_events (ready_at) where status = 'pending';
create index if not exists ecosystem_point_events_campaign on public.ecosystem_point_events (campaign_id, status) where campaign_id is not null;

-- 2b. Links, daily limit and visits.
create table if not exists public.share_links (
  token text primary key check (token ~ '^[A-Za-z0-9]{10}$'),
  campaign_id uuid not null references public.share_campaigns(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  device text check (device is null or device ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (campaign_id, member_id)
);
create index if not exists share_links_member on public.share_links (member_id, created_at desc);
alter table public.share_links enable row level security;
drop policy if exists share_links_own on public.share_links;
create policy share_links_own on public.share_links for select using (member_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.share_links from anon, authenticated;
grant select on public.share_links to authenticated;

create table if not exists public.share_daily (
  member_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  campaign_id uuid not null references public.share_campaigns(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, day, campaign_id)
);
alter table public.share_daily enable row level security;
drop policy if exists share_daily_own on public.share_daily;
create policy share_daily_own on public.share_daily for select using (member_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.share_daily from anon, authenticated;
grant select on public.share_daily to authenticated;

-- Who opened which link. Never shown to the sponsor or the sharer (privacy); FLAME PH staff only.
create table if not exists public.share_visits (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.share_campaigns(id) on delete cascade,
  token text not null,
  sharer_id uuid not null references auth.users(id) on delete cascade,
  visitor_id uuid references auth.users(id) on delete cascade,
  week date not null,
  result text not null check (result in ('added', 'self', 'own', 'same_device', 'repeat_week', 'pool_empty', 'unverified',
                                         'inactive', 'sale_only', 'off')),
  created_at timestamptz not null default now()
);
create unique index if not exists share_visits_weekly on public.share_visits (campaign_id, visitor_id, week) where result = 'added';
create index if not exists share_visits_sale on public.share_visits (campaign_id, visitor_id, sharer_id) where result = 'added';
alter table public.share_visits enable row level security;
drop policy if exists share_visits_staff on public.share_visits;
create policy share_visits_staff on public.share_visits for select using (public.is_admin());
revoke all on public.share_visits from anon, authenticated;

-- 4. Settings, OFF. Allowances are campaign capacity per calendar month (Philippine time), never points or money.
insert into public.settings (key, value, is_public)
select 'share_earn', jsonb_build_object(
  'on', false,
  'allowance', jsonb_build_object('starter', 1000, 'micro', 2500, 'neo', 5000, 'pro', 15000, 'champion', 30000),
  'daily_campaigns', 5, 'visit_hold_days', 2, 'sale_hold_days', 14), false
where not exists (select 1 from public.settings where key = 'share_earn');

-- 3. Rules. Server key only; the website checks the signed-in member and then calls these.
create or replace function public.share_conf() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('on', false, 'allowance', '{}'::jsonb, 'daily_campaigns', 5, 'visit_hold_days', 2, 'sale_hold_days', 14)
         || coalesce((select value from public.settings where key = 'share_earn'), '{}'::jsonb);
$$;

create or replace function public.share_period(t timestamptz default now()) returns text
language sql stable as $$ select to_char(t at time zone 'Asia/Manila', 'YYYY-MM') $$;

-- A confirmed, active member.
create or replace function public.share_member_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                 where p.id = p_user and p.status = 'active' and u.email_confirmed_at is not null);
$$;

-- Points a campaign has already promised (pending) or given (counted).
create or replace function public.share_campaign_used(p_campaign uuid) returns table (pending int, issued int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(points) filter (where status = 'pending'), 0)::int, coalesce(sum(points) filter (where status = 'counted'), 0)::int
  from public.ecosystem_point_events where client = 'share' and campaign_id = p_campaign;
$$;

-- This month's allowance for one sponsor. An ended campaign keeps only what it promised or gave; the rest comes back
-- for the same month. A rejected campaign uses nothing. Nothing rolls over to the next month.
create or replace function public.share_allowance(p_user uuid)
returns table (tier text, monthly int, allocated int, left_this_month int, period text)
language sql stable security definer set search_path = public as $$
  with t as (select lower(coalesce(p.tier, 'free')) as tier from public.profiles p where p.id = p_user),
  m as (select t.tier, coalesce((public.share_conf() -> 'allowance' ->> t.tier)::int, 0) as monthly from t),
  a as (
    select coalesce(sum(case when c.status = 'ended' then (select u.pending + u.issued from public.share_campaign_used(c.id) u)
                             else c.allocation end), 0)::int as allocated
    from public.share_campaigns c
    where c.sponsor_id = p_user and c.period = public.share_period() and c.status <> 'rejected'
  )
  select m.tier, case when m.tier = 'free' then 0 else greatest(m.monthly, 0) end, a.allocated,
         greatest((case when m.tier = 'free' then 0 else greatest(m.monthly, 0) end) - a.allocated, 0), public.share_period()
  from m, a;
$$;

create or replace function public.share_campaign_create(p_sponsor uuid, p_business uuid, p_site text, p_title text, p_blurb text,
  p_url text, p_visit int, p_sale int, p_allocation int, p_device text default null)
returns table (result text, id uuid)
language plpgsql security definer set search_path = public as $$
declare
  al record;
  new_id uuid;
begin
  if not coalesce((public.share_conf() ->> 'on')::boolean, false) then return query select 'off'::text, null::uuid; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('share-allowance:' || p_sponsor::text, 0));
  if not public.share_member_ok(p_sponsor) then return query select 'unverified'::text, null::uuid; return; end if;
  if not exists (select 1 from public.businesses b where b.id = p_business and b.owner_id = p_sponsor)
     or not public.business_is_public(p_business) then
    return query select 'not_your_business'::text, null::uuid; return;
  end if;
  select * into al from public.share_allowance(p_sponsor);
  if al.monthly <= 0 then return query select 'no_allowance'::text, null::uuid; return; end if;
  if p_allocation is null or p_allocation < 10 or p_allocation > al.left_this_month then
    return query select 'over_allowance'::text, null::uuid; return;
  end if;
  insert into public.share_campaigns (sponsor_id, business_id, site, title, blurb, dest_url, visit_points, sale_points, allocation,
                                      period, sponsor_device)
  values (p_sponsor, p_business, p_site, btrim(p_title), btrim(p_blurb), btrim(p_url), coalesce(p_visit, 0), coalesce(p_sale, 0),
          p_allocation, public.share_period(), p_device)
  returning share_campaigns.id into new_id;
  return query select 'submitted'::text, new_id;
exception when check_violation then
  return query select 'invalid'::text, null::uuid;
end; $$;

-- Sponsor: pause, resume or end their own campaign. Ending gives the unused part back for this month only.
create or replace function public.share_campaign_set(p_sponsor uuid, p_campaign uuid, p_action text) returns text
language plpgsql security definer set search_path = public as $$
declare c public.share_campaigns;
begin
  select * into c from public.share_campaigns where id = p_campaign and sponsor_id = p_sponsor for update;
  if not found then return 'missing'; end if;
  if p_action = 'pause' and c.status = 'active' then
    update public.share_campaigns set status = 'paused', updated_at = now() where id = c.id; return 'paused';
  elsif p_action = 'resume' and c.status = 'paused' and c.period = public.share_period() then
    update public.share_campaigns set status = 'active', updated_at = now() where id = c.id; return 'active';
  elsif p_action = 'end' and c.status in ('submitted', 'active', 'paused') then
    update public.share_campaigns set status = case when c.status = 'submitted' then 'rejected' else 'ended' end,
      review_note = case when c.status = 'submitted' then 'Withdrawn by the sponsor.' else review_note end,
      ended_at = now(), updated_at = now() where id = c.id;
    return 'ended';
  end if;
  return 'not_allowed';
end; $$;

-- FLAME PH admin: approve (goes live) or decline a submitted campaign.
create or replace function public.share_campaign_review(p_admin uuid, p_campaign uuid, p_approve boolean, p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare c public.share_campaigns;
begin
  select * into c from public.share_campaigns where id = p_campaign for update;
  if not found or c.status <> 'submitted' then return 'missing'; end if;
  if p_approve and (c.period <> public.share_period() or not public.business_is_public(c.business_id)
                    or not exists (select 1 from public.businesses b where b.id = c.business_id and b.owner_id = c.sponsor_id)) then
    return 'not_eligible';
  end if;
  update public.share_campaigns set status = case when p_approve then 'active' else 'rejected' end,
    review_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), reviewed_by = p_admin, reviewed_at = now(), updated_at = now(),
    ended_at = case when p_approve then null else now() end
  where id = c.id;
  return case when p_approve then 'active' else 'rejected' end;
end; $$;

-- A member asks for their link. One reusable link per member and campaign; the first link of a campaign each Manila day
-- counts toward the daily limit of distinct campaigns (default 5), across all four websites (all links are made here).
create or replace function public.share_link(p_member uuid, p_campaign uuid, p_device text default null)
returns table (result text, token text, used_today int, daily_limit int)
language plpgsql security definer set search_path = public as $$
declare
  c public.share_campaigns;
  cap int := greatest(coalesce((public.share_conf() ->> 'daily_campaigns')::int, 5), 1);
  today date := (now() at time zone 'Asia/Manila')::date;
  n int;
  tok text;
  u record;
begin
  if not coalesce((public.share_conf() ->> 'on')::boolean, false) then return query select 'off'::text, null::text, 0, cap; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('share-daily:' || p_member::text, 0));
  select count(*) into n from public.share_daily d where d.member_id = p_member and d.day = today;
  select * into c from public.share_campaigns where id = p_campaign;
  if not found or c.status <> 'active' or c.period <> public.share_period() then return query select 'inactive'::text, null::text, n, cap; return; end if;
  if not public.share_member_ok(p_member) then return query select 'unverified'::text, null::text, n, cap; return; end if;
  if p_member = c.sponsor_id or exists (select 1 from public.businesses b where b.id = c.business_id and b.owner_id = p_member) then
    return query select 'own'::text, null::text, n, cap; return;
  end if;
  select * into u from public.share_campaign_used(c.id);
  if c.allocation - u.pending - u.issued < greatest(c.visit_points, 1) then return query select 'pool_empty'::text, null::text, n, cap; return; end if;
  if not exists (select 1 from public.share_daily d where d.member_id = p_member and d.day = today and d.campaign_id = c.id) then
    if n >= cap then return query select 'daily_limit'::text, null::text, n, cap; return; end if;
    insert into public.share_daily (member_id, day, campaign_id) values (p_member, today, c.id);
    n := n + 1;
  end if;
  select l.token into tok from public.share_links l where l.campaign_id = c.id and l.member_id = p_member;
  if tok is null then
    loop
      tok := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', 1 + floor(random() * 57)::int, 1), '')
              from generate_series(1, 10));
      begin
        insert into public.share_links (token, campaign_id, member_id, device) values (tok, c.id, p_member, p_device);
        exit;
      exception when unique_violation then
        if exists (select 1 from public.share_links l where l.campaign_id = c.id and l.member_id = p_member) then
          select l.token into tok from public.share_links l where l.campaign_id = c.id and l.member_id = p_member; exit;
        end if;
      end;
    end loop;
  elsif p_device is not null then
    update public.share_links set device = p_device where share_links.token = tok and device is null;
  end if;
  return query select 'ok'::text, tok, n, cap;
end; $$;

-- Someone opened a link while signed in to FLAME PH. Points for the sharer start pending.
create or replace function public.share_visit(p_token text, p_visitor uuid, p_device text default null)
returns table (result text, points int, ready_at timestamptz, dest_url text, site text)
language plpgsql security definer set search_path = public as $$
declare
  l public.share_links;
  c public.share_campaigns;
  u record;
  wk date := date_trunc('week', now() at time zone 'Asia/Manila')::date;
  hold int := greatest(coalesce((public.share_conf() ->> 'visit_hold_days')::int, 2), 0);
  res text := 'added';
  rdy timestamptz := now() + make_interval(days => hold);
begin
  select * into l from public.share_links where token = p_token;
  if not found then return query select 'missing'::text, 0, null::timestamptz, null::text, null::text; return; end if;
  -- One campaign at a time, so two visits can't both take the last points in the pool.
  select * into c from public.share_campaigns where id = l.campaign_id for update;
  if not coalesce((public.share_conf() ->> 'on')::boolean, false) then res := 'off';
  elsif c.status <> 'active' or c.period <> public.share_period() then res := 'inactive';
  elsif p_visitor is null or not public.share_member_ok(p_visitor) then res := 'unverified';
  elsif p_visitor = l.member_id then res := 'self';
  elsif p_visitor = c.sponsor_id or exists (select 1 from public.businesses b where b.id = c.business_id and b.owner_id = p_visitor) then res := 'own';
  elsif p_device is not null and (p_device = l.device or p_device = c.sponsor_device) then res := 'same_device';
  elsif exists (select 1 from public.share_visits v where v.campaign_id = c.id and v.visitor_id = p_visitor and v.week = wk and v.result = 'added') then res := 'repeat_week';
  elsif c.visit_points = 0 then res := 'sale_only';
  else
    select * into u from public.share_campaign_used(c.id);
    if c.allocation - u.pending - u.issued < c.visit_points then res := 'pool_empty'; end if;
  end if;

  if res in ('added', 'sale_only') then
    insert into public.share_visits (campaign_id, token, sharer_id, visitor_id, week, result)
    values (c.id, l.token, l.member_id, p_visitor, wk, 'added');
  elsif p_visitor is not null and res <> 'off' then
    insert into public.share_visits (campaign_id, token, sharer_id, visitor_id, week, result) values (c.id, l.token, l.member_id, p_visitor, wk, res);
  end if;
  if res = 'added' then
    insert into public.ecosystem_point_events (client, idem_key, user_id, event_type, source_id, points, status, campaign_id, ready_at, reason)
    values ('share', 'sv:' || c.id::text || ':' || p_visitor::text || ':' || wk::text, l.member_id, 'share_visit', c.id::text,
            c.visit_points, 'pending', c.id, rdy, 'Verified visit');
    return query select 'added'::text, c.visit_points, rdy, c.dest_url, c.site; return;
  end if;
  return query select res, 0, null::timestamptz, c.dest_url, c.site;
end; $$;

-- MarketplacePH: an order that came through a link is completed. Points stay pending until the hold after completion
-- passes (default 14 days, MarketplacePH's dispute window); MarketplacePH voids the event if the order is disputed or refunded before then. If the buyer's
-- visit already earned this sharer visit points, the sale adds only the difference (10 + 90 = 100).
create or replace function public.share_sale(p_token text, p_buyer uuid, p_order text, p_completed timestamptz)
returns table (result text, points int, ready_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  l public.share_links;
  c public.share_campaigns;
  u record;
  hold int := greatest(coalesce((public.share_conf() ->> 'sale_hold_days')::int, 14), 0);
  key text;
  credit int;
  rdy timestamptz;
begin
  if p_order is null or p_order !~ '^[A-Za-z0-9_-]{4,60}$' then return query select 'invalid'::text, 0, null::timestamptz; return; end if;
  select * into l from public.share_links where token = p_token;
  if not found then return query select 'missing'::text, 0, null::timestamptz; return; end if;
  select * into c from public.share_campaigns where id = l.campaign_id for update;
  key := 'ss:' || c.id::text || ':' || p_order;
  if exists (select 1 from public.ecosystem_point_events e where e.client = 'share' and e.idem_key = key) then
    return query select 'duplicate'::text, 0, null::timestamptz; return;
  end if;
  if not coalesce((public.share_conf() ->> 'on')::boolean, false) then return query select 'off'::text, 0, null::timestamptz; return; end if;
  if c.sale_points = 0 or c.status not in ('active', 'paused') then return query select 'inactive'::text, 0, null::timestamptz; return; end if;
  if p_buyer is null or not public.share_member_ok(p_buyer) then return query select 'unverified'::text, 0, null::timestamptz; return; end if;
  if p_buyer = l.member_id then return query select 'self'::text, 0, null::timestamptz; return; end if;
  if p_buyer = c.sponsor_id or exists (select 1 from public.businesses b where b.id = c.business_id and b.owner_id = p_buyer) then
    return query select 'own'::text, 0, null::timestamptz; return;
  end if;
  credit := c.sale_points - case when exists (
      select 1 from public.share_visits v join public.ecosystem_point_events e
        on e.client = 'share' and e.idem_key = 'sv:' || c.id::text || ':' || v.visitor_id::text || ':' || v.week::text
      where v.campaign_id = c.id and v.visitor_id = p_buyer and v.sharer_id = l.member_id and v.result = 'added'
        and e.user_id = l.member_id and e.status in ('pending', 'counted')) then c.visit_points else 0 end;
  select * into u from public.share_campaign_used(c.id);
  if credit <= 0 then return query select 'covered'::text, 0, null::timestamptz; return; end if;
  if c.allocation - u.pending - u.issued < credit then return query select 'pool_empty'::text, 0, null::timestamptz; return; end if;
  rdy := greatest(coalesce(p_completed, now()), now() - interval '30 days') + make_interval(days => hold);
  insert into public.ecosystem_point_events (client, idem_key, user_id, event_type, source_id, points, status, campaign_id, ready_at, reason)
  values ('share', key, l.member_id, 'share_sale', c.id::text, credit, 'pending', c.id, rdy, 'Completed order');
  return query select 'added'::text, credit, rdy;
end; $$;

-- An order was disputed, refunded or cancelled, or FLAME PH staff found a problem. Pending points are released back to
-- the campaign; an approved reward is reversed by marking it voided (history is kept, nothing is deleted).
create or replace function public.share_void(p_key text, p_reason text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v public.ecosystem_point_events;
begin
  update public.ecosystem_point_events e set status = 'voided', voided_at = now(),
    reason = left(coalesce(nullif(btrim(p_reason), ''), e.reason), 120)
  where e.client = 'share' and e.idem_key = p_key and e.status in ('pending', 'counted')
  returning * into v;
  if not found then
    return case when exists (select 1 from public.ecosystem_point_events e where e.client = 'share' and e.idem_key = p_key) then 'already' else 'missing' end;
  end if;
  return 'voided';
end; $$;

-- Hourly: approve pending rewards whose hold has passed (for members still active), and end last month's campaigns.
-- Returns what was approved, one row per member, for the "your points are ready" notice.
create or replace function public.share_release()
returns table (user_id uuid, points int, events int)
language plpgsql security definer set search_path = public as $$
begin
  update public.share_campaigns set status = 'ended', ended_at = now(), updated_at = now()
  where status in ('active', 'paused') and period < public.share_period();
  update public.share_campaigns set status = 'rejected', review_note = coalesce(review_note, 'Not reviewed within its month.'),
    ended_at = now(), updated_at = now()
  where status = 'submitted' and period < public.share_period();
  return query
  with done as (
    update public.ecosystem_point_events e set status = 'counted', approved_at = now()
    where e.client = 'share' and e.status = 'pending' and e.ready_at <= now() and e.points > 0
      and exists (select 1 from public.profiles p where p.id = e.user_id and p.status = 'active')
    returning e.user_id, e.points
  )
  select d.user_id, sum(d.points)::int, count(*)::int from done d group by d.user_id;
end; $$;

-- Anyone: the live campaigns, with only what a member needs to decide to share. Never the sponsor's id.
create or replace function public.share_discover(p_site text default null)
returns table (id uuid, business_name text, business_slug text, site text, title text, blurb text, dest_url text,
               visit_points int, sale_points int, pool_left int, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, b.name, b.slug, c.site, c.title, c.blurb, c.dest_url, c.visit_points, c.sale_points,
         greatest(c.allocation - u.pending - u.issued, 0), c.created_at
  from public.share_campaigns c join public.businesses b on b.id = c.business_id
  cross join lateral public.share_campaign_used(c.id) u
  where coalesce((public.share_conf() ->> 'on')::boolean, false)
    and c.status = 'active' and c.period = public.share_period() and public.business_is_public(c.business_id)
    and (p_site is null or c.site = p_site)
  order by greatest(c.allocation - u.pending - u.issued, 0) > 0 desc, c.created_at desc
  limit 60;
$$;

-- A sponsor's own campaign totals (or an admin's view). No visitor or sharer identity.
create or replace function public.share_campaign_totals(p_campaign uuid)
returns table (allocation int, pending int, issued int, voided int, left_in_pool int, visits int, sales int, sharers int)
language sql stable security definer set search_path = public as $$
  select c.allocation, u.pending, u.issued,
    coalesce((select sum(e.points) from public.ecosystem_point_events e where e.client = 'share' and e.campaign_id = c.id and e.status = 'voided'), 0)::int,
    greatest(c.allocation - u.pending - u.issued, 0),
    (select count(*) from public.ecosystem_point_events e where e.client = 'share' and e.campaign_id = c.id and e.event_type = 'share_visit' and e.status in ('pending', 'counted'))::int,
    (select count(*) from public.ecosystem_point_events e where e.client = 'share' and e.campaign_id = c.id and e.event_type = 'share_sale' and e.status in ('pending', 'counted'))::int,
    (select count(*) from public.share_links l where l.campaign_id = c.id)::int
  from public.share_campaigns c cross join lateral public.share_campaign_used(c.id) u
  where c.id = p_campaign and (c.sponsor_id = auth.uid() or public.is_admin() or auth.uid() is null);
$$;

revoke all on function public.share_conf() from public, anon, authenticated;
revoke all on function public.share_member_ok(uuid) from public, anon, authenticated;
revoke all on function public.share_campaign_used(uuid) from public, anon, authenticated;
revoke all on function public.share_allowance(uuid) from public, anon, authenticated;
revoke all on function public.share_campaign_create(uuid, uuid, text, text, text, text, int, int, int, text) from public, anon, authenticated;
revoke all on function public.share_campaign_set(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.share_campaign_review(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.share_link(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.share_visit(text, uuid, text) from public, anon, authenticated;
revoke all on function public.share_sale(text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.share_void(text, text) from public, anon, authenticated;
revoke all on function public.share_release() from public, anon, authenticated;
revoke all on function public.share_campaign_totals(uuid) from public, anon;
grant execute on function public.share_allowance(uuid), public.share_campaign_create(uuid, uuid, text, text, text, text, int, int, int, text),
  public.share_campaign_set(uuid, uuid, text), public.share_campaign_review(uuid, uuid, boolean, text), public.share_link(uuid, uuid, text),
  public.share_visit(text, uuid, text), public.share_sale(text, uuid, text, timestamptz), public.share_void(text, text),
  public.share_release(), public.share_campaign_totals(uuid) to service_role;
grant execute on function public.share_campaign_totals(uuid) to authenticated;
grant execute on function public.share_discover(text) to anon, authenticated, service_role;

-- 5. Notices about rewards (points ready, campaign approved).
alter table public.member_notifications drop constraint if exists member_notifications_kind_check;
alter table public.member_notifications add constraint member_notifications_kind_check
  check (kind in ('message', 'lead', 'quote', 'request', 'notice', 'record', 'workshop', 'application', 'staff', 'site', 'reward'));
alter table public.notification_prefs add column if not exists rewards_push boolean not null default true;
alter table public.notification_prefs add column if not exists rewards_email boolean not null default false;

-- 6. Audit log purposes.
alter table public.ecosystem_access_log drop constraint if exists ecosystem_access_log_purpose_check;
alter table public.ecosystem_access_log add constraint ecosystem_access_log_purpose_check
  check (purpose in ('sign_in', 'sign_in_to_hub', 'badge_check', 'session_check', 'logout_notice', 'consent_off_notice',
                     'switch_change', 'business_share', 'site_alert', 'point_event', 'points_check', 'share_offers', 'share_sale'));

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select bool_and(relrowsecurity) from pg_class where oid in ('public.share_campaigns'::regclass, 'public.share_links'::regclass,
--        'public.share_daily'::regclass, 'public.share_visits'::regclass);                                                   -- true
--   b. select has_function_privilege('authenticated', 'public.share_visit(text,uuid,text)', 'execute');                     -- false
--   c. select (value ->> 'on')::boolean from public.settings where key = 'share_earn';                                      -- false
--   d. select count(*) from public.ecosystem_point_events where status = 'pending';                                         -- 0
--   e. select pg_get_constraintdef(oid) like '%reward%' from pg_constraint where conname = 'member_notifications_kind_check'; -- true
