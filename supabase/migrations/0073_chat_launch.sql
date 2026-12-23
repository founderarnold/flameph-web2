-- 0073: Chat launch switches and the 2-week pilot (FLAME PH Chat, Launch phase; owner's brief, 23 Dec 2026).
--
-- Nothing here changes how chat works today. Every phase stays on for everyone until an admin changes a switch in
-- Admin > Chat launch. Nothing is deleted or renamed; no existing row is changed.
--
--   1. settings row "chat_switches": one switch per chat phase, each 'off', 'pilot' (only the pilot members) or
--      'everyone'. Starts as today: every phase 'everyone', pilot measuring 'off'. The app reads it on every chat page
--      (no redeploy), and the database checks it too, so a switched-off feature can't be used by calling the database
--      directly:
--        live       Phase 1 live updates and "is typing" (off: the chat checks for new messages every 20 seconds)
--        hub        Phase 2 chats from the other sites listed in /messages (off: hidden here; each site keeps its own)
--        comforts   Phase 3 photos, PDFs, voice notes, replies, reactions (database refuses new ones when off)
--        groups     Phase 4 group chats and announcement channels (database refuses new group messages when off)
--        team       Phase 5 the shared Business inbox (database refuses new staff-written notes when off)
--        languages  Phase 6 Taglish and Bisaya chat words and the Translate button (off: English, no Translate)
--        metrics    pilot measuring: timings and counts from the phone (never message text)
--      Turning a switch off never deletes or hides a message that was already sent.
--   2. chat_pilot_members: who is in the pilot (one FLAME chapter, one MarketplacePH store, one Manager's Pizza branch,
--      one NegosyoDepot supplier). Admins add and remove people; a member can see only their own row.
--   3. chat_pilot_events: what the pilot measures. Send to arrival time (milliseconds), failed sends (an error code),
--      unread checks (the top-bar number against the chat list) and complaints (a fixed reason and an optional note
--      the member writes). Never message text, never who the chat is with. Members can't read any row, not even their
--      own: only admins (through the admin screen) see the numbers. Rows come only through log_chat_events() and
--      log_chat_complaint(), and only while the "metrics" switch is on for that member.
--   4. chat_pilot_report(from, to): the numbers against the pilot targets, for the admin screen (server only).
--
-- Undo: supabase/rollback/0073_chat_launch_undo.sql. Tests (local copy only): supabase/tests/0073-database-tests.sql.

begin;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The switches.
-- ---------------------------------------------------------------------------------------------------------------
insert into public.settings (key, value, is_public)
values ('chat_switches', jsonb_build_object(
  'version', 1, 'live', 'everyone', 'hub', 'everyone', 'comforts', 'everyone', 'groups', 'everyone',
  'team', 'everyone', 'languages', 'everyone', 'metrics', 'off'), true)
on conflict (key) do nothing;

-- 2. The pilot members (needed by the switch check below).
create table if not exists public.chat_pilot_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  site text not null check (site in ('flameph', 'marketplaceph', 'managerspizza', 'negosyodepot')),
  place text not null check (char_length(btrim(place)) between 2 and 80),
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  removed_at timestamptz
);
alter table public.chat_pilot_members enable row level security;
revoke all on public.chat_pilot_members from public, anon, authenticated;
grant select on public.chat_pilot_members to authenticated;
drop policy if exists chat_pilot_members_own on public.chat_pilot_members;
create policy chat_pilot_members_own on public.chat_pilot_members for select to authenticated using (user_id = auth.uid());
drop policy if exists chat_pilot_members_admin on public.chat_pilot_members;
create policy chat_pilot_members_admin on public.chat_pilot_members for select to authenticated using (public.is_admin());

-- A switch's setting: 'off', 'pilot' or 'everyone'. Anything unknown counts as the starting value (today's behaviour:
-- 'everyone' for the phases, 'off' for measuring).
create or replace function public.chat_switch_mode(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select case when v in ('off', 'pilot', 'everyone') then v when p_name = 'metrics' then 'off' else 'everyone' end
  from (select (select s.value ->> p_name from public.settings s where s.key = 'chat_switches') as v) x;
$$;
revoke all on function public.chat_switch_mode(text) from public;
grant execute on function public.chat_switch_mode(text) to anon, authenticated, service_role;

-- Is this switch on for the signed-in member? 'pilot' = only for a pilot member who has not been removed.
create or replace function public.chat_switch_on(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.chat_switch_mode(p_name)
    when 'everyone' then true
    when 'pilot' then exists (select 1 from public.chat_pilot_members p where p.user_id = auth.uid() and p.removed_at is null)
    else false end;
$$;
revoke all on function public.chat_switch_on(text) from public, anon;
grant execute on function public.chat_switch_on(text) to authenticated, service_role;

-- Every switch at once, for the signed-in member (the app asks only when a switch is set to 'pilot').
create or replace function public.my_chat_switches() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_object_agg(n, public.chat_switch_on(n))
  from unnest(array['live', 'hub', 'comforts', 'groups', 'team', 'languages', 'metrics']) n;
$$;
revoke all on function public.my_chat_switches() from public, anon;
grant execute on function public.my_chat_switches() to authenticated;

-- The database refuses a switched-off feature ('feature_paused'), whatever calls it. Only for a member's own action:
-- messages the database writes by itself (greeting, away message) are not member actions and are not stopped here.
create or replace function public.chat_feature_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare need text := tg_argv[0];
begin
  if auth.uid() is null then return new; end if;
  -- direct_messages: only a reply or a file needs Phase 3; plain text always goes.
  if tg_table_name = 'direct_messages' then
    if new.reply_to is null and new.attachment_path is null then return new; end if;
  end if;
  -- business_chat_notes: only a note a person writes. The "took this chat by replying" events that the database adds
  -- while a message is saved must never stop the message itself.
  if tg_table_name = 'business_chat_notes' then
    if new.kind <> 'note' then return new; end if;
  end if;
  if not public.chat_switch_on(need) then raise exception 'feature_paused' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.chat_feature_guard() from public, anon, authenticated;

drop trigger if exists chat_switch_comforts on public.direct_messages;
create trigger chat_switch_comforts before insert on public.direct_messages
  for each row execute function public.chat_feature_guard('comforts');
drop trigger if exists chat_switch_comforts on public.message_reactions;
create trigger chat_switch_comforts before insert on public.message_reactions
  for each row execute function public.chat_feature_guard('comforts');
drop trigger if exists chat_switch_groups on public.group_messages;
create trigger chat_switch_groups before insert on public.group_messages
  for each row execute function public.chat_feature_guard('groups');
drop trigger if exists chat_switch_groups on public.group_message_reactions;
create trigger chat_switch_groups before insert on public.group_message_reactions
  for each row execute function public.chat_feature_guard('groups');
drop trigger if exists chat_switch_team on public.business_chat_notes;
create trigger chat_switch_team before insert on public.business_chat_notes
  for each row execute function public.chat_feature_guard('team');

-- ---------------------------------------------------------------------------------------------------------------
-- 3. What the pilot measures.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.chat_pilot_events (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('arrival', 'send_failed', 'unread_check', 'complaint')),
  -- arrival: milliseconds from tapping Send to the message coming back on the live connection (null = it never came
  --          back live within 60 seconds; the code says why).
  ms int check (ms is null or ms between 0 and 600000),
  -- unread_check: n1 = the top-bar number, n2 = how many chats the list shows as unread.
  n1 int check (n1 is null or n1 between 0 and 100000),
  n2 int check (n2 is null or n2 between 0 and 100000),
  code text check (code is null or code ~ '^[a-z0-9_]{1,40}$'),
  place text not null default 'chat' check (place in ('chat', 'group', 'team', 'list')),
  note text check (note is null or (kind = 'complaint' and char_length(note) <= 300)),
  pilot boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists chat_pilot_events_time on public.chat_pilot_events (created_at desc);
create index if not exists chat_pilot_events_user on public.chat_pilot_events (user_id, created_at desc);
alter table public.chat_pilot_events enable row level security;
revoke all on public.chat_pilot_events from public, anon, authenticated;
grant select on public.chat_pilot_events to authenticated;
revoke all on sequence public.chat_pilot_events_id_seq from public, anon, authenticated;
drop policy if exists chat_pilot_events_admin on public.chat_pilot_events;
create policy chat_pilot_events_admin on public.chat_pilot_events for select to authenticated using (public.is_admin());

-- Up to 25 timings or checks at once, from the member's own phone. Returns how many were kept (0 while measuring is
-- off for this member). At most 600 a member per hour; extra ones are dropped, never an error for the chat.
create or replace function public.log_chat_events(p_events jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); e jsonb; kept int := 0; room int; k text; c text; pl text; pilot boolean;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.chat_switch_on('metrics') then return 0; end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' then return 0; end if;
  room := 600 - (select count(*) from public.chat_pilot_events where user_id = me and created_at > now() - interval '1 hour')::int;
  pilot := exists (select 1 from public.chat_pilot_members p where p.user_id = me and p.removed_at is null);
  for e in select x from jsonb_array_elements(p_events) x limit 25 loop
    exit when kept >= room;
    k := e ->> 'kind';
    continue when k not in ('arrival', 'send_failed', 'unread_check');
    c := nullif(left(lower(regexp_replace(coalesce(e ->> 'code', ''), '[^a-zA-Z0-9_]', '', 'g')), 40), '');
    pl := coalesce(e ->> 'place', 'chat');
    continue when pl not in ('chat', 'group', 'team', 'list');
    insert into public.chat_pilot_events (user_id, kind, ms, n1, n2, code, place, pilot)
    values (me, k,
      case when (e ->> 'ms') ~ '^\d{1,6}$' and (e ->> 'ms')::int <= 600000 then (e ->> 'ms')::int end,
      case when (e ->> 'n1') ~ '^\d{1,5}$' then (e ->> 'n1')::int end,
      case when (e ->> 'n2') ~ '^\d{1,5}$' then (e ->> 'n2')::int end,
      c, pl, pilot);
    kept := kept + 1;
  end loop;
  return kept;
end $$;
revoke all on function public.log_chat_events(jsonb) from public, anon;
grant execute on function public.log_chat_events(jsonb) to authenticated;

-- "Something wrong with chat?": a fixed reason and an optional short note. At most 5 a member per day.
create or replace function public.log_chat_complaint(p_reason text, p_note text) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not public.chat_switch_on('metrics') then raise exception 'feature_paused'; end if;
  if p_reason not in ('slow', 'missing', 'unread_wrong', 'failed_send', 'confusing', 'other') then raise exception 'bad_reason'; end if;
  if (select count(*) from public.chat_pilot_events where user_id = me and kind = 'complaint' and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many';
  end if;
  insert into public.chat_pilot_events (user_id, kind, code, place, note, pilot)
  values (me, 'complaint', p_reason, 'list', nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          exists (select 1 from public.chat_pilot_members p where p.user_id = me and p.removed_at is null));
  return true;
end $$;
revoke all on function public.log_chat_complaint(text, text) from public, anon;
grant execute on function public.log_chat_complaint(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. The report against the pilot targets. Server only (the admin screen), or an admin.
--    arrivals   timed sends; a send that never came back live counts as slower than 2 seconds
--    under_2s   share of timed sends back within 2 seconds (target 95%)
--    p50 / p95  milliseconds
--    failed     sends that showed "Didn't send" (each try counts once)
--    unread     unread checks, and how many disagreed (top bar said unread but the list showed none, or the reverse)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.chat_pilot_report(p_from timestamptz, p_to timestamptz, p_pilot_only boolean default true) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not (coalesce(auth.role(), '') = 'service_role' or public.is_admin()) then raise exception 'not_allowed'; end if;
  with ev as (
    select * from public.chat_pilot_events
    where created_at >= p_from and created_at < p_to and (not p_pilot_only or pilot)
  ), arr as (select ms from ev where kind = 'arrival')
  select jsonb_build_object(
    'members', (select count(distinct user_id) from ev),
    'arrivals', (select count(*) from arr),
    'under_2s', (select count(*) from arr where ms is not null and ms < 2000),
    'no_echo', (select count(*) from arr where ms is null),
    'p50', (select percentile_disc(0.5) within group (order by coalesce(ms, 600000)) from arr),
    'p95', (select percentile_disc(0.95) within group (order by coalesce(ms, 600000)) from arr),
    'failed', (select count(*) from ev where kind = 'send_failed'),
    'failed_codes', coalesce((select jsonb_object_agg(code, n) from (select coalesce(code, 'unknown') code, count(*) n from ev where kind = 'send_failed' group by 1) f), '{}'::jsonb),
    'unread_checks', (select count(*) from ev where kind = 'unread_check'),
    'unread_mismatch', (select count(*) from ev where kind = 'unread_check' and (coalesce(n1, 0) > 0) <> (coalesce(n2, 0) > 0)),
    'complaints', (select count(*) from ev where kind = 'complaint'),
    'complaint_codes', coalesce((select jsonb_object_agg(code, n) from (select code, count(*) n from ev where kind = 'complaint' group by 1) f), '{}'::jsonb)
  ) into out;
  return out;
end $$;
revoke all on function public.chat_pilot_report(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.chat_pilot_report(timestamptz, timestamptz, boolean) to authenticated, service_role;

commit;
