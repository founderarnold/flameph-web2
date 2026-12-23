-- Undo 0073: chat launch switches and the pilot measuring. Roll the app back to before the 0073 PR first (the app also
-- works without 0073: every chat phase then stays on for everyone and measuring is simply not shown).
-- Kept: every chat, message, group, reaction and staff note, exactly as they are. Switches never deleted messages, so
-- nothing has to be brought back.
-- The pilot roster, the measuring rows (numbers and complaint notes, never message text) and the switch settings are
-- copied into schema backup_0073_undo first, then removed. Delete that schema once the pilot report is written and kept.
begin;

-- A copy from an earlier undo is kept under a new name, never overwritten.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'backup_0073_undo') then
    execute format('alter schema backup_0073_undo rename to %I', 'backup_0073_undo_' || to_char(clock_timestamp(), 'YYYYMMDD_HH24MISS'));
  end if;
end $$;
create schema backup_0073_undo;
revoke all on schema backup_0073_undo from public, anon, authenticated;
create table backup_0073_undo.chat_pilot_members as select * from public.chat_pilot_members;
create table backup_0073_undo.chat_pilot_events as select * from public.chat_pilot_events;
create table backup_0073_undo.settings as select * from public.settings where key = 'chat_switches';

-- The database checks go first, so every feature works for everyone again at once.
drop trigger if exists chat_switch_comforts on public.direct_messages;
drop trigger if exists chat_switch_comforts on public.message_reactions;
drop trigger if exists chat_switch_groups on public.group_messages;
drop trigger if exists chat_switch_groups on public.group_message_reactions;
drop trigger if exists chat_switch_team on public.business_chat_notes;
drop function if exists public.chat_feature_guard();

drop function if exists public.chat_pilot_report(timestamptz, timestamptz, boolean);
drop function if exists public.log_chat_complaint(text, text);
drop function if exists public.log_chat_events(jsonb);
drop function if exists public.my_chat_switches();
drop function if exists public.chat_switch_on(text);
drop function if exists public.chat_switch_mode(text);
drop table if exists public.chat_pilot_events;
drop table if exists public.chat_pilot_members;
delete from public.settings where key = 'chat_switches';

commit;
