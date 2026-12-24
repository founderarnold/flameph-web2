-- 0078: Phase 7 Step 8. Call spending card and auto-stop (owner's plan, 24 Dec 2026).
--
-- Only ADDS things. Nothing is deleted or renamed; no chat, message or call content is touched or read.
--
-- 1. Warnings at 50%, 75% and 90% of the monthly cap (was: 80% and the cap). The settings row "call_relay_cap" gets
--    a "warn_steps" list (only if it has none yet). Each step warns the admins ONCE a month: call_relay_months gets a
--    "warned_steps" list of when each warning went out (numbers and times only).
-- 2. mark_relay_warning(step): the server job marks a step as warned, once (two calls at once can't send two warnings).
--    Server key only (no chat or call content).
-- 3. call_relay_state() now also says 'unknown' when the numbers can't be trusted: the cap setting is missing, or the
--    counting trigger from 0077 is missing. The server treats 'unknown' like 'reached': no new helper passes (play safe).
--    Phone-to-phone calls and text chat keep working. Admins also see the percentage used and the warning steps.
--
-- Undo: supabase/rollback/0078_call_spend_undo.sql. Tests (local copy only): supabase/tests/0078-database-tests.sql.

begin;

-- 1. Warning steps.
update public.settings set value = value || jsonb_build_object('warn_steps', jsonb_build_array(0.5, 0.75, 0.9))
 where key = 'call_relay_cap' and not (value ? 'warn_steps');

alter table public.call_relay_months add column if not exists warned_steps jsonb not null default '{}'::jsonb;

-- 2. Mark one warning step as sent (once per month). Returns true only for the call that marked it.
create or replace function public.mark_relay_warning(p_step text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  mo date := public.call_relay_month_of(now());
  n int;
begin
  -- Only the server key may call this (see the grant below).
  if p_step is null or p_step !~ '^(50|75|90|100)$' then return false; end if;
  insert into public.call_relay_months (month) values (mo) on conflict (month) do nothing;
  update public.call_relay_months set warned_steps = warned_steps || jsonb_build_object(p_step, now()), updated_at = now()
   where month = mo and not (warned_steps ? p_step);
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.mark_relay_warning(text) from public, anon, authenticated;
grant execute on function public.mark_relay_warning(text) to service_role;

-- 3. Where this month stands against the cap. Numbers only (members see only the state word).
create or replace function public.call_relay_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c jsonb := (select value from public.settings where key = 'call_relay_cap');
  cap numeric := greatest(0, coalesce((c ->> 'cap_php')::numeric, 0));
  rate numeric := coalesce((c ->> 'php_per_usd')::numeric, 60);
  price numeric := coalesce((c ->> 'usd_per_gb')::numeric, 0.05);
  kbps numeric := coalesce((c ->> 'kbps_each_way')::numeric, 100);
  steps jsonb := coalesce(c -> 'warn_steps', '[0.5, 0.75, 0.9]'::jsonb);
  first_step numeric := coalesce((select min(x::numeric) from jsonb_array_elements_text(coalesce(c -> 'warn_steps', '[0.5]'::jsonb)) x), 0.5);
  m public.call_relay_months;
  live_seconds bigint;
  gb numeric;
  php numeric;
  pct numeric;
  st text;
  counting boolean := exists (select 1 from pg_trigger where tgname = 'calls_count_route' and tgrelid = 'public.calls'::regclass and tgenabled <> 'D');
begin
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' then return jsonb_build_object('state', 'not_signed_in'); end if;
  select * into m from public.call_relay_months where month = public.call_relay_month_of(now());
  -- Calls going through the helper right now count too (so a long call can't slip past the cap).
  select coalesce(sum(extract(epoch from (now() - answered_at)))::bigint, 0) into live_seconds
    from public.calls where status = 'connected' and route = 'relay';
  -- Both phones receive from the helper: 2 x kbit/s each way.
  gb := (coalesce(m.relay_seconds, 0) + live_seconds) * kbps * 2 * 1000 / 8 / 1e9;
  php := gb * price * rate;
  pct := case when cap > 0 then php / cap else 1 end;
  st := case
    when c is null or not counting then 'unknown'          -- numbers missing: play safe, no new helper passes
    when cap <= 0 or php >= cap then 'reached'
    when pct >= first_step then 'near'
    else 'ok' end;
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    return jsonb_build_object('state', st);
  end if;
  return jsonb_build_object(
    'state', st, 'used_php', round(php, 2), 'cap_php', cap, 'gb', round(gb, 3), 'pct', round(pct * 100, 1),
    'warn_steps', steps, 'warned_steps', coalesce(m.warned_steps, '{}'::jsonb),
    'relay_calls', coalesce(m.relay_calls, 0), 'direct_calls', coalesce(m.direct_calls, 0),
    'relay_minutes', round((coalesce(m.relay_seconds, 0) + live_seconds) / 60.0, 1));
end $$;
revoke all on function public.call_relay_state() from public, anon;
grant execute on function public.call_relay_state() to authenticated, service_role;

commit;
