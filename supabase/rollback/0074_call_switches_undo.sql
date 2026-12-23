-- Undo 0074: call switches and call history. Roll the app back to before the 0074 pull request first (the app also
-- works without 0074: every call switch then simply reads as off).
-- Kept: every chat, message, group and staff note, exactly as they are (0074 never touched them).
-- The call history and the call switch values are copied into schema backup_0074_undo first, then removed. The chat
-- switches (0073) go back to exactly how 0073 made them work. Delete the backup schema once it is no longer needed.
begin;

-- A copy from an earlier undo is kept under a new name, never overwritten.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'backup_0074_undo') then
    execute format('alter schema backup_0074_undo rename to %I', 'backup_0074_undo_' || to_char(clock_timestamp(), 'YYYYMMDD_HH24MISS'));
  end if;
end $$;
create schema backup_0074_undo;
revoke all on schema backup_0074_undo from public, anon, authenticated, service_role;
create table backup_0074_undo.calls as select * from public.calls;
create table backup_0074_undo.settings as select * from public.settings where key = 'chat_switches';

drop trigger if exists calls_before_insert on public.calls;
drop function if exists public.calls_before_insert();
drop table if exists public.calls;

-- Take the four call keys out of the switch row (the chat phase switches keep their current values).
update public.settings set value = value - 'voice_calls' - 'call_relay' - 'video_calls' - 'group_calls'
 where key = 'chat_switches';

-- The two functions exactly as 0073 made them.
create or replace function public.chat_switch_mode(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select case when v in ('off', 'pilot', 'everyone') then v when p_name = 'metrics' then 'off' else 'everyone' end
  from (select (select s.value ->> p_name from public.settings s where s.key = 'chat_switches') as v) x;
$$;
revoke all on function public.chat_switch_mode(text) from public;
grant execute on function public.chat_switch_mode(text) to anon, authenticated, service_role;

create or replace function public.my_chat_switches() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_object_agg(n, public.chat_switch_on(n))
  from unnest(array['live', 'hub', 'comforts', 'groups', 'team', 'languages', 'metrics']) n;
$$;
revoke all on function public.my_chat_switches() from public, anon;
grant execute on function public.my_chat_switches() to authenticated;

commit;
