-- Undo 0078 (call spending warnings). Keeps a copy of the warning times first, then removes only what 0078 added and
-- puts back the 0077 version of call_relay_state(). Calls, messages and chats are not touched.
begin;
create table if not exists public.backup_0078_undo as select month, warned_steps from public.call_relay_months;
alter table public.backup_0078_undo enable row level security;
revoke all on public.backup_0078_undo from public, anon, authenticated;

drop function if exists public.mark_relay_warning(text);
alter table public.call_relay_months drop column if exists warned_steps;
update public.settings set value = value - 'warn_steps' where key = 'call_relay_cap';

-- 5. Where this month stands against the cap. Numbers only (members see only the state word).
create or replace function public.call_relay_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c jsonb := coalesce((select value from public.settings where key = 'call_relay_cap'), '{}'::jsonb);
  cap numeric := greatest(0, coalesce((c ->> 'cap_php')::numeric, 0));
  rate numeric := coalesce((c ->> 'php_per_usd')::numeric, 60);
  price numeric := coalesce((c ->> 'usd_per_gb')::numeric, 0.05);
  kbps numeric := coalesce((c ->> 'kbps_each_way')::numeric, 100);
  warn numeric := coalesce((c ->> 'warn_at')::numeric, 0.8);
  m public.call_relay_months;
  live_seconds bigint;
  gb numeric;
  php numeric;
begin
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then return jsonb_build_object('state', 'not_signed_in'); end if;
  select * into m from public.call_relay_months where month = public.call_relay_month_of(now());
  -- Calls going through the helper right now count too (so a long call can't slip past the cap).
  select coalesce(sum(extract(epoch from (now() - answered_at)))::bigint, 0) into live_seconds
    from public.calls where status = 'connected' and route = 'relay';
  -- Both phones receive from the helper: 2 x kbit/s each way.
  gb := (coalesce(m.relay_seconds, 0) + live_seconds) * kbps * 2 * 1000 / 8 / 1e9;
  php := gb * price * rate;
  -- Members' phones only learn ok / near / reached. The peso numbers are for admins and the server job.
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    return jsonb_build_object('state', case when cap <= 0 or php >= cap then 'reached' when php >= cap * warn then 'near' else 'ok' end);
  end if;
  return jsonb_build_object(
    'state', case when cap <= 0 or php >= cap then 'reached' when php >= cap * warn then 'near' else 'ok' end,
    'used_php', round(php, 2), 'cap_php', cap, 'gb', round(gb, 3),
    'relay_calls', coalesce(m.relay_calls, 0), 'direct_calls', coalesce(m.direct_calls, 0),
    'relay_minutes', round((coalesce(m.relay_seconds, 0) + live_seconds) / 60.0, 1));
end $$;
revoke all on function public.call_relay_state() from public, anon;
grant execute on function public.call_relay_state() to authenticated, service_role;

commit;
