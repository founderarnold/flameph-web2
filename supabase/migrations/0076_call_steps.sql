-- 0076: Phase 7 Step 5. The steps of a one-to-one voice call (FLAME PH Chat calls; owner's plan, 23 Dec 2026).
--
-- Only ADDS things. Nothing is deleted or renamed; no chat or message is touched. Calls stay switched off
-- (Admin > Chat launch) until the owner turns them on, and every step below checks the 0075 rules again.
--
-- 1. call_signals: the short "handshake" notes two phones swap to connect directly (an offer, an answer, network
--    routes, and "it's ringing"). Only the two people in the call can read them. No voice is ever saved: the voice
--    goes straight between the two phones. When the call ends, the notes are emptied (the network details in them
--    are no longer needed), and only the empty rows stay as a count.
-- 2. Four steps members may take, each a database function that checks who is asking:
--      start_call(chat)          the caller taps Call. Refused unless call_permission() says 'ok'.
--      send_call_signal(call, kind, note)   swap handshake notes while the call is ringing or on.
--      answer_call(call)         the other person taps Answer (the rules are checked again, from their side).
--      end_call(call, reason)    either person hangs up, declines, or the phones could not connect.
--    Members still cannot write to the call tables directly.
-- 3. Live updates: calls and call_signals join the Realtime list. Realtime follows row level security, so a member
--    only ever receives their own calls.
--
-- Undo: supabase/rollback/0076_call_steps_undo.sql. Tests (local copy only): supabase/tests/0076-database-tests.sql.

begin;

-- 1. Handshake notes.
create table if not exists public.call_signals (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.calls(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('ringing', 'offer', 'answer', 'ice')),
  payload jsonb,                                   -- emptied (null) when the call ends
  created_at timestamptz not null default now()
);
create index if not exists call_signals_call_idx on public.call_signals (call_id, id);

alter table public.call_signals enable row level security;
revoke all on public.call_signals from public, anon, authenticated, service_role;
grant select on public.call_signals to authenticated;

-- Is the signed-in member one of the two people in this call?
create or replace function public.is_call_party(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.calls c where c.id = p_call and auth.uid() in (c.caller_id, c.callee_id));
$$;
revoke all on function public.is_call_party(uuid) from public, anon;
grant execute on function public.is_call_party(uuid) to authenticated;

drop policy if exists call_signals_own on public.call_signals;
create policy call_signals_own on public.call_signals for select to authenticated using (public.is_call_party(call_id));

-- Calls that were left hanging (a phone lost signal or the browser closed) are closed, so nobody stays "busy".
create or replace function public.close_stale_calls(p_people uuid[]) returns void
language sql security definer set search_path = public as $$
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'missed'
   where status = 'ringing' and started_at < now() - interval '90 seconds'
     and (caller_id = any (p_people) or callee_id = any (p_people));
  update public.calls set status = 'ended', ended_at = now(), end_reason = 'failed'
   where status = 'connected' and answered_at < now() - interval '6 hours'
     and (caller_id = any (p_people) or callee_id = any (p_people));
  update public.call_signals s set payload = null
   from public.calls c where c.id = s.call_id and c.status = 'ended' and s.payload is not null
     and (c.caller_id = any (p_people) or c.callee_id = any (p_people));
$$;
revoke all on function public.close_stale_calls(uuid[]) from public, anon, authenticated;

-- 2a. Start a call. Returns the new call's id. The 0075 check on new call rows runs the permission rules.
create or replace function public.start_call(p_conversation uuid) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.conversations;
  other uuid;
  why text;
  new_id uuid;
begin
  if me is null then raise exception 'call_not_signed_in' using errcode = 'P0001'; end if;
  why := public.call_permission(p_conversation, 'voice');
  if why = 'calls_off' then raise exception 'feature_paused' using errcode = 'P0001'; end if;
  if why <> 'ok' then raise exception '%', 'call_' || why using errcode = 'P0001'; end if;
  select * into c from public.conversations where id = p_conversation;
  other := case when me = c.member_a then c.member_b else c.member_a end;

  -- No more than 20 call attempts in 10 minutes from one person (stops ringing someone over and over).
  if (select count(*) from public.calls where caller_id = me and started_at > now() - interval '10 minutes') >= 20 then
    raise exception 'call_too_many' using errcode = 'P0001';
  end if;

  perform public.close_stale_calls(array[me, other]);
  if exists (select 1 from public.calls where status <> 'ended' and me in (caller_id, callee_id)) then
    raise exception 'call_you_are_on_a_call' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.calls where status <> 'ended' and other in (caller_id, callee_id)) then
    -- The other person is on another call: saved as a "busy" call so it shows in history later.
    insert into public.calls (conversation_id, caller_id, callee_id, kind, status, ended_at, end_reason)
    values (p_conversation, me, other, 'voice', 'ended', now(), 'busy') returning id into new_id;
    return new_id;
  end if;

  insert into public.calls (conversation_id, caller_id, callee_id, kind, status, route)
  values (p_conversation, me, other, 'voice', 'ringing', 'direct') returning id into new_id;
  return new_id;
end $$;
revoke all on function public.start_call(uuid) from public, anon;
grant execute on function public.start_call(uuid) to authenticated;

-- 2b. Swap a handshake note. Offer: caller only. Answer and "ringing": the other person only. Routes: both.
create or replace function public.send_call_signal(p_call uuid, p_kind text, p_payload jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k public.calls;
begin
  select * into k from public.calls where id = p_call;
  if me is null or not found or me not in (k.caller_id, k.callee_id) then raise exception 'call_not_yours' using errcode = 'P0001'; end if;
  if k.status = 'ended' then raise exception 'call_ended' using errcode = 'P0001'; end if;
  if p_kind not in ('ringing', 'offer', 'answer', 'ice') then raise exception 'call_bad_signal' using errcode = 'P0001'; end if;
  if (p_kind = 'offer' and me <> k.caller_id) or (p_kind in ('answer', 'ringing') and me <> k.callee_id) then
    raise exception 'call_bad_signal' using errcode = 'P0001';
  end if;
  if p_kind = 'answer' and k.status <> 'connected' then raise exception 'call_bad_signal' using errcode = 'P0001'; end if;
  if p_payload is not null and (jsonb_typeof(p_payload) <> 'object' or length(p_payload::text) > 12000) then
    raise exception 'call_bad_signal' using errcode = 'P0001';
  end if;
  if (select count(*) from public.call_signals where call_id = p_call and sender_id = me) >= 150 then
    raise exception 'call_too_many' using errcode = 'P0001';
  end if;
  insert into public.call_signals (call_id, sender_id, kind, payload) values (p_call, me, p_kind, p_payload);
end $$;
revoke all on function public.send_call_signal(uuid, text, jsonb) from public, anon;
grant execute on function public.send_call_signal(uuid, text, jsonb) to authenticated;

-- 2c. The other person answers. The rules are checked again, from their side (switch, pilot, blocks, accounts).
-- Returns 'ok', 'ended' (too late: the caller hung up or it rang out), or the reason it is refused; a refused answer
-- ends the call as failed, so the caller's screen stops ringing too.
create or replace function public.answer_call(p_call uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k public.calls;
  why text;
begin
  select * into k from public.calls where id = p_call for update;
  if me is null or not found or me <> k.callee_id then raise exception 'call_not_yours' using errcode = 'P0001'; end if;
  if k.status <> 'ringing' then return 'ended'; end if;
  if k.started_at < now() - interval '90 seconds' then
    perform public.close_stale_calls(array[me]);
    return 'ended';
  end if;
  why := public.call_permission(k.conversation_id, k.kind);
  if why <> 'ok' then
    update public.calls set status = 'ended', ended_at = now(), end_reason = 'failed' where id = p_call;
    update public.call_signals set payload = null where call_id = p_call;
    return why;
  end if;
  update public.calls set status = 'connected', answered_at = now() where id = p_call;
  return 'ok';
end $$;
revoke all on function public.answer_call(uuid) from public, anon;
grant execute on function public.answer_call(uuid) to authenticated;

-- 2d. Hang up. The database decides the reason from who hangs up and when, so history is always right:
--   still ringing: the caller = cancelled, the other person = declined (or missed / failed when the phone says so);
--   connected: completed (or failed when the phones lost each other).
create or replace function public.end_call(p_call uuid, p_reason text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k public.calls;
  why text;
begin
  select * into k from public.calls where id = p_call for update;
  if me is null or not found or me not in (k.caller_id, k.callee_id) then raise exception 'call_not_yours' using errcode = 'P0001'; end if;
  if k.status <> 'ended' then
    why := case
      when p_reason = 'failed' then 'failed'
      when k.status = 'connected' then 'completed'
      when p_reason = 'missed' then 'missed'
      when me = k.caller_id then 'cancelled'
      else 'declined' end;
    update public.calls set status = 'ended', ended_at = now(), end_reason = why where id = p_call;
  end if;
  update public.call_signals set payload = null where call_id = p_call and payload is not null;
end $$;
revoke all on function public.end_call(uuid, text) from public, anon;
grant execute on function public.end_call(uuid, text) to authenticated;

-- 3. Live updates. Skipped quietly on a database without Realtime (a local test copy).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls') then
      alter publication supabase_realtime add table public.calls;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals') then
      alter publication supabase_realtime add table public.call_signals;
    end if;
  end if;
end $$;

commit;
