-- 0074: Phase 7 Step 3. Call switches and call history (FLAME PH Chat calls; owner's plan, 23 Dec 2026).
--
-- Only ADDS things. Nothing is deleted or renamed, no chat or message is touched, and nothing changes for members:
-- every new switch starts OFF and there is no Call button yet.
--
--   1. Four new switches in the existing "chat_switches" settings row (Admin > Chat launch), all 'off':
--        voice_calls   one-to-one voice calls
--        call_relay    the rented call helper (TURN relay) for phones that can't connect directly
--        video_calls   LOCKED off: higher tier, needs the owner's tier and cost approval (plan Step 15)
--        group_calls   LOCKED off: same
--      The existing chat switches keep their values; only the four missing keys are added.
--      chat_switch_mode() now treats a missing or unknown call switch as 'off' (the chat phases still default to
--      'everyone', measuring to 'off', exactly as in 0073), and always answers 'off' for the two locked ones, whatever
--      the row says. A later, separate database update lifts the lock after the owner approves.
--   2. public.calls: the call history. Who called whom, in which chat, voice or video, when it rang, was answered and
--      ended, how long it lasted, how it ended, and whether it went direct or through the call helper.
--      NEVER any sound, recording, transcript, phone number or internet (IP) address.
--      Row level security ON. A member can read only calls they made or received. Nobody can write rows from the
--      website yet (no insert/update/delete rights); later steps add checked database functions for that.
--      The server (service) key has NO rights on this table either: call history is private, like messages.
--      A database check refuses a call while its switch is off, and refuses a call between people who are not the two
--      members of that chat.
--
-- Undo: supabase/rollback/0074_call_switches_undo.sql. Tests (local copy only): supabase/tests/0074-database-tests.sql.

begin;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. The call switches.
-- ---------------------------------------------------------------------------------------------------------------
-- Add only the missing keys; a value already there is kept (jsonb "||" with the existing row on the right).
update public.settings
   set value = jsonb_build_object('voice_calls', 'off', 'call_relay', 'off', 'video_calls', 'off', 'group_calls', 'off') || value
 where key = 'chat_switches';
insert into public.settings (key, value, is_public)
values ('chat_switches', jsonb_build_object(
  'version', 1, 'live', 'everyone', 'hub', 'everyone', 'comforts', 'everyone', 'groups', 'everyone',
  'team', 'everyone', 'languages', 'everyone', 'metrics', 'off',
  'voice_calls', 'off', 'call_relay', 'off', 'video_calls', 'off', 'group_calls', 'off'), true)
on conflict (key) do nothing;

-- Same as 0073, plus: call switches default to 'off', and the two higher-tier switches are always 'off' for now.
create or replace function public.chat_switch_mode(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_name in ('video_calls', 'group_calls') then 'off'
    when v in ('off', 'pilot', 'everyone') then v
    when p_name in ('metrics', 'voice_calls', 'call_relay') then 'off'
    else 'everyone' end
  from (select (select s.value ->> p_name from public.settings s where s.key = 'chat_switches') as v) x;
$$;
revoke all on function public.chat_switch_mode(text) from public;
grant execute on function public.chat_switch_mode(text) to anon, authenticated, service_role;

-- Every switch at once, for the signed-in member (now with the four call switches).
create or replace function public.my_chat_switches() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_object_agg(n, public.chat_switch_on(n))
  from unnest(array['live', 'hub', 'comforts', 'groups', 'team', 'languages', 'metrics',
                    'voice_calls', 'call_relay', 'video_calls', 'group_calls']) n;
$$;
revoke all on function public.my_chat_switches() from public, anon;
grant execute on function public.my_chat_switches() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Call history.
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id uuid not null references auth.users(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'voice' check (kind in ('voice', 'video')),
  status text not null default 'ringing' check (status in ('ringing', 'connected', 'ended')),
  started_at timestamptz not null default now(),          -- when the caller tapped Call
  answered_at timestamptz,                                -- when the other person answered (null = never answered)
  ended_at timestamptz,
  -- How it ended. completed = talked and hung up; missed = rang out; declined = the other person said no;
  -- cancelled = the caller hung up before an answer; busy = the other person was on another call; failed = the phones
  -- could not connect; limit_reached = the monthly spend cap stopped a call that needed the call helper.
  end_reason text check (end_reason in ('completed', 'missed', 'declined', 'cancelled', 'busy', 'failed', 'limit_reached')),
  route text check (route in ('direct', 'relay')),        -- only which way it went; never an address
  duration_seconds int generated always as (
    case when answered_at is not null and ended_at is not null
      then greatest(0, floor(extract(epoch from (ended_at - answered_at))))::int end) stored,
  check (caller_id <> callee_id),
  check (answered_at is null or answered_at >= started_at),
  check (ended_at is null or ended_at >= started_at),
  check ((status = 'ended') = (ended_at is not null)),
  check ((status = 'ended') = (end_reason is not null)),
  check (status <> 'connected' or answered_at is not null)
);
create index if not exists calls_caller_idx on public.calls (caller_id, started_at desc);
create index if not exists calls_callee_idx on public.calls (callee_id, started_at desc);
create index if not exists calls_conversation_idx on public.calls (conversation_id, started_at desc);

alter table public.calls enable row level security;
-- Locked by default: nobody (not visitors, not members, not the server key) gets rights, then members get read only.
revoke all on public.calls from public, anon, authenticated, service_role;
grant select on public.calls to authenticated;
drop policy if exists calls_own on public.calls;
create policy calls_own on public.calls for select to authenticated using (auth.uid() in (caller_id, callee_id));

-- Database checks on every new call, whoever writes it: the switch must be on for the caller, and the two people must
-- be the two members of that chat.
create or replace function public.calls_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = new.conversation_id;
  if not found or least(new.caller_id, new.callee_id) <> least(c.member_a, c.member_b)
     or greatest(new.caller_id, new.callee_id) <> greatest(c.member_a, c.member_b) then
    raise exception 'call_not_in_chat' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and not public.chat_switch_on(case new.kind when 'video' then 'video_calls' else 'voice_calls' end) then
    raise exception 'feature_paused' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.calls_before_insert() from public, anon, authenticated;
drop trigger if exists calls_before_insert on public.calls;
create trigger calls_before_insert before insert on public.calls for each row execute function public.calls_before_insert();

commit;
