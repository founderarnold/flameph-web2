-- 0077: Phase 7 Step 7. The call helper (a RENTED relay: Cloudflare Realtime TURN) and its hard monthly spend cap.
--
-- Only ADDS things. Nothing is deleted or renamed; no chat, message or call content is touched or read.
--
-- 1. settings row "call_relay_cap" (not public): the owner's monthly cap in pesos (₱500, owner 24 Dec 2026) and the
--    numbers used to estimate the cost. Changed only by an admin in Admin > Chat launch.
-- 2. call_relay_months: per month, NUMBERS ONLY: how many answered calls went direct, how many needed the call
--    helper, and the helper's minutes. Never an address, a name, or who called whom. Locked: admins read it.
-- 3. When a call ends, a trigger adds it to this month's numbers (route + minutes only).
-- 4. set_call_route(call, 'relay'): one of the two people in a connected call says "this call went through the
--    helper" (the phone sees which way its connection went). Only direct -> relay; never the other way.
-- 5. call_relay_state(): 'ok' / 'near' (80% of the cap) / 'reached', with the estimated pesos. Numbers only.
--    Members' phones ask it (through the server) before getting a helper pass; at 'reached', no new helper passes.
--    Text chat and direct calls keep working.
--
-- The estimate is on the SAFE side: it assumes 100 kbit/s each way for a voice call through the helper (a real
-- voice call uses less), counts both phones, and ignores Cloudflare's free allowance. Cloudflare's price (checked
-- 24 Dec 2026): USD 0.05 per GB sent from Cloudflare to the phones.
--
-- Undo: supabase/rollback/0077_call_relay_undo.sql. Tests (local copy only): supabase/tests/0077-database-tests.sql.

begin;

-- 1. The cap (admin-only setting).
insert into public.settings (key, value, is_public)
values ('call_relay_cap', jsonb_build_object(
  'cap_php', 500,            -- the owner's hard monthly cap, in pesos
  'php_per_usd', 60,         -- a safe (high) exchange rate for the estimate
  'usd_per_gb', 0.05,        -- Cloudflare Realtime TURN price per GB (egress)
  'kbps_each_way', 100,      -- safe estimate for one voice call through the helper
  'warn_at', 0.8             -- warn the owner at 80%
), false)
on conflict (key) do nothing;

-- 2. Monthly numbers.
create table if not exists public.call_relay_months (
  month date primary key,                          -- first day of the month (Asia/Manila)
  direct_calls int not null default 0,             -- answered calls that went phone to phone
  relay_calls int not null default 0,              -- answered calls that needed the call helper
  relay_seconds bigint not null default 0,         -- talk time through the helper
  warned_near_at timestamptz,                      -- when the owner was warned at 80%
  warned_reached_at timestamptz,                   -- when the owner was told the cap was reached
  updated_at timestamptz not null default now()
);
alter table public.call_relay_months enable row level security;
revoke all on public.call_relay_months from public, anon, authenticated, service_role;
grant select on public.call_relay_months to authenticated;
-- The server job that warns the owner reads and marks the "warned" times (numbers only, never chat or call content).
grant select, update (warned_near_at, warned_reached_at) on public.call_relay_months to service_role;
drop policy if exists call_relay_months_admin on public.call_relay_months;
create policy call_relay_months_admin on public.call_relay_months for select to authenticated using (public.is_admin());

create or replace function public.call_relay_month_of(t timestamptz) returns date
language sql immutable set search_path = public as $$
  select date_trunc('month', t at time zone 'Asia/Manila')::date $$;

-- 3. Count each call once, when it ends (answered calls only; numbers only). An answered call that never connected
--    ('failed', still 'direct') is not counted as a direct call. Minutes through the helper are always counted (cost).
create or replace function public.calls_count_route() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ended' and old.status is distinct from 'ended' and new.answered_at is not null
     and (new.end_reason is distinct from 'failed' or new.route = 'relay') then
    insert into public.call_relay_months as m (month, direct_calls, relay_calls, relay_seconds)
    values (public.call_relay_month_of(new.ended_at),
            case when coalesce(new.route, 'direct') = 'relay' then 0 else 1 end,
            case when new.route = 'relay' then 1 else 0 end,
            case when new.route = 'relay' then coalesce(new.duration_seconds, 0) else 0 end)
    on conflict (month) do update set
      direct_calls = m.direct_calls + excluded.direct_calls,
      relay_calls = m.relay_calls + excluded.relay_calls,
      relay_seconds = m.relay_seconds + excluded.relay_seconds,
      updated_at = now();
  end if;
  return new;
end $$;
revoke all on function public.calls_count_route() from public, anon, authenticated;
drop trigger if exists calls_count_route on public.calls;
create trigger calls_count_route after update of status on public.calls
  for each row execute function public.calls_count_route();

-- 4. "This call went through the helper."
create or replace function public.set_call_route(p_call uuid, p_route text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k public.calls;
begin
  if me is null then return 'not_signed_in'; end if;
  if p_route is null or p_route not in ('direct', 'relay') then return 'bad_route'; end if;
  select * into k from public.calls where id = p_call for update;
  if not found or me not in (k.caller_id, k.callee_id) then return 'not_found'; end if;
  if k.status <> 'connected' then return 'not_connected'; end if;
  if p_route = 'relay' and coalesce(k.route, 'direct') <> 'relay' then
    update public.calls set route = 'relay' where id = p_call;
  end if;
  return 'ok';
end $$;
revoke all on function public.set_call_route(uuid, text) from public, anon;
grant execute on function public.set_call_route(uuid, text) to authenticated;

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
