-- Undo 0076: the steps of a voice call. Roll the app back to before the 0076 pull request first.
-- Kept: every chat, message and call history row (calls) exactly as they are.
-- The handshake notes (call_signals) are copied to backup_0076_undo.call_signals first, then removed with the four
-- call steps. Calls leave the Realtime list again.
begin;

create schema if not exists backup_0076_undo;
revoke all on schema backup_0076_undo from public, anon, authenticated, service_role;
drop table if exists backup_0076_undo.call_signals;
create table backup_0076_undo.call_signals as select * from public.call_signals;
alter table backup_0076_undo.call_signals enable row level security;

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals') then
    alter publication supabase_realtime drop table public.call_signals;
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls') then
    alter publication supabase_realtime drop table public.calls;
  end if;
end $$;

drop function if exists public.end_call(uuid, text);
drop function if exists public.answer_call(uuid);
drop function if exists public.send_call_signal(uuid, text, jsonb);
drop function if exists public.start_call(uuid);
drop function if exists public.close_stale_calls(uuid[]);
drop policy if exists call_signals_own on public.call_signals;
drop table if exists public.call_signals;
drop function if exists public.is_call_party(uuid);

commit;
