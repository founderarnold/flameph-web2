-- Undo for 0061_points_for_activity.sql. Run only if the owner asks to take points for FLAME PH activity back out.
-- Take a backup first.
-- Points from FLAME PH activity stop counting in balances at once (member_points_raw counts NegosyoDepot's rows only, as
-- in 0059). The ecosystem_point_events rows and the post_shares table and its rows are KEPT (nothing is deleted); with
-- the triggers gone nothing writes to them. The wider client and event type lists stay, so the kept rows stay valid.

begin;

drop trigger if exists points_feed_posts on public.feed_posts;
drop trigger if exists points_feed_reactions on public.feed_reactions;
drop trigger if exists points_feed_comments on public.feed_comments;
drop trigger if exists points_post_shares on public.post_shares;
drop trigger if exists points_member_follows on public.member_follows;
drop trigger if exists points_friendships on public.friendships;
drop trigger if exists points_profiles on public.profiles;
drop trigger if exists points_businesses on public.businesses;
drop trigger if exists points_deals on public.deals;
drop trigger if exists points_member_milestones on public.member_milestones;

drop function if exists public.points_feed_posts();
drop function if exists public.points_feed_reactions();
drop function if exists public.points_feed_comments();
drop function if exists public.points_post_shares();
drop function if exists public.points_member_follows();
drop function if exists public.points_friendships();
drop function if exists public.points_profiles();
drop function if exists public.points_businesses();
drop function if exists public.points_deals();
drop function if exists public.points_member_milestones();
drop function if exists public.flame_points(text, uuid, text, text, uuid);
drop function if exists public.flame_points_void(text);

-- Members can no longer add share rows.
revoke insert on public.post_shares from authenticated;

-- 0059's rules again.
create or replace function public.ecosystem_point_award(p_client text, p_key text, p_user uuid, p_type text, p_source text)
returns table (result text, points int)
language plpgsql security definer set search_path = public as $$
declare
  w int := case p_type when 'first_listing_approved' then 30 when 'profile_complete' then 15 when 'quote_answered_fast' then 5
                       when 'deal_confirmed' then 20 when 'deal_review' then 10 when 'referral_first_listing' then 50 end;
  d0 timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  m0 timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  prev public.ecosystem_point_events;
  st text := 'counted';
begin
  if w is null or p_user is null then return query select 'invalid'::text, 0; return; end if;
  -- One member at a time, so two calls can't both pass a cap.
  perform pg_advisory_xact_lock(hashtextextended('ecosystem-points:' || p_user::text, 0));
  select * into prev from public.ecosystem_point_events e where e.client = p_client and e.idem_key = p_key;
  if found then
    return query select (case when prev.status = 'voided' then 'voided' else 'duplicate' end)::text, (case when prev.status = 'counted' then prev.points else 0 end);
    return;
  end if;
  if p_type in ('first_listing_approved', 'profile_complete') and exists (select 1 from public.ecosystem_point_events e
       where e.user_id = p_user and e.client = p_client and e.event_type = p_type and e.status = 'counted') then
    st := 'capped';
  elsif p_type = 'quote_answered_fast' and (select count(*) from public.ecosystem_point_events e where e.user_id = p_user
       and e.client = p_client and e.event_type = p_type and e.status = 'counted' and e.created_at >= m0) >= 10 then
    st := 'capped';
  elsif (select coalesce(sum(e.points), 0) from public.ecosystem_point_events e where e.user_id = p_user and e.client = p_client
       and e.status = 'counted' and e.created_at >= d0) + w > 100 then
    st := 'capped';
  elsif (select coalesce(sum(e.points), 0) from public.ecosystem_point_events e where e.user_id = p_user and e.client = p_client
       and e.status = 'counted' and e.created_at >= m0) + w > 400 then
    st := 'capped';
  end if;
  insert into public.ecosystem_point_events (client, idem_key, user_id, event_type, source_id, points, status)
  values (p_client, p_key, p_user, p_type, p_source, case when st = 'counted' then w else 0 end, st);
  return query select (case when st = 'counted' then 'added' else 'capped' end)::text, (case when st = 'counted' then w else 0 end);
end; $$;
revoke all on function public.ecosystem_point_award(text, text, uuid, text, text) from public, anon, authenticated;

create or replace function public.ecosystem_point_event(p_client text, p_key text, p_user uuid, p_type text, p_source text)
returns table (result text, points int)
language plpgsql security definer set search_path = public as $$
declare
  r record;
  inviter uuid;
begin
  -- The invite bonus is FLAME PH's to give: a site can't send it.
  if p_type = 'referral_first_listing' then return query select 'invalid'::text, 0; return; end if;
  select * into r from public.ecosystem_point_award(p_client, p_key, p_user, p_type, p_source);
  if p_type = 'first_listing_approved' and r.result = 'added' then
    select p.referred_by into inviter from public.profiles p join auth.users u on u.id = p.id
    where p.id = p_user and u.email_confirmed_at is not null;
    if inviter is not null and inviter <> p_user and exists (select 1 from public.profiles x where x.id = inviter and x.status = 'active') then
      perform public.ecosystem_point_award(p_client, 'invite:' || p_user::text, inviter, 'referral_first_listing', p_user::text);
    end if;
  end if;
  return query select r.result, r.points;
end; $$;
revoke all on function public.ecosystem_point_event(text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ecosystem_point_event(text, text, uuid, text, text) to service_role;

create or replace function public.member_points_raw(uid uuid) returns table (earned bigint, spent bigint, balance bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select
      (select count(*) from public.profiles p join auth.users u on u.id = p.id where p.referred_by = uid and u.email_confirmed_at is not null) * 50
    + (select count(*) from public.business_reviews where user_id = uid) * 10
    + (select count(*) from public.event_registrations where user_id = uid) * 20
    + (select count(*) from public.member_milestones where user_id = uid) * 15
    + (select count(*) from public.deal_participants where user_id = uid) * 10
    + coalesce((select r.counted from public.member_reputation(uid) r), 0) * 20
    + coalesce((select sum(x.points) from public.ecosystem_point_events x where x.user_id = uid and x.client = 'negosyodepot' and x.status = 'counted'), 0) as earned
  ), s as (
    select coalesce(sum(points),0) as spent from public.reward_redemptions where user_id = uid and status <> 'cancelled'
  )
  select e.earned::bigint, s.spent::bigint, (e.earned - s.spent)::bigint from e, s;
$$;
revoke all on function public.member_points_raw(uuid) from public, anon, authenticated;
grant execute on function public.member_points_raw(uuid) to service_role;

commit;
