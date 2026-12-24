-- Undo 0077 (call helper numbers and cap). Keeps a copy of the monthly numbers first, then removes only what 0077
-- added. Calls, messages and chats are not touched (calls.route already existed in 0074).
begin;
create table if not exists public.backup_0077_undo as select * from public.call_relay_months;
alter table public.backup_0077_undo enable row level security;
revoke all on public.backup_0077_undo from public, anon, authenticated;
create table if not exists public.backup_0077_undo_cap as select * from public.settings where key = 'call_relay_cap';
alter table public.backup_0077_undo_cap enable row level security;
revoke all on public.backup_0077_undo_cap from public, anon, authenticated;

drop trigger if exists calls_count_route on public.calls;
drop function if exists public.calls_count_route();
drop function if exists public.set_call_route(uuid, text);
drop function if exists public.call_relay_state();
drop function if exists public.call_relay_month_of(timestamptz);
drop policy if exists call_relay_months_admin on public.call_relay_months;
drop table if exists public.call_relay_months;
delete from public.settings where key = 'call_relay_cap';
commit;
