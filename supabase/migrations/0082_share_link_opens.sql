-- 0082: My links. Counts how many people opened a member's own share links (step 3 of the share links review,
-- owner GO 28 Dec 2026; the owner approves this database update separately).
--
-- Additive only. One new table and two new functions. Nothing existing is changed or removed, and no points are given
-- or taken: opens are information only.
--
--   1. share_link_opens: NUMBERS ONLY. One row per link and Manila day, with how many people opened it. The member who
--      owns the link sees the numbers, never who opened it. No names, emails, internet addresses, device IDs or cookies.
--   2. share_open_record(): the website's server counts one open. Server key only. 'invite' = a member's invite link
--      (member code), 'offer' = a Share and earn link (code from 0063). The same person counts once per link and day,
--      using the duplicate guard from 0046 (ad_metric_seen: a one-way code made by the website's server, deleted after
--      2 days by the existing hourly ad_metric_purge()). The owner of the link never counts. At most 2,000 a day per link.
--   3. share_open_totals(): the signed-in member's own totals per link, all time and the last 7 Manila days.
--
-- REUSED: ad_metric_seen + ad_metric_purge (0046), profiles.member_code (0003), share_links (0063).
-- Undo: supabase/rollback/0082_share_link_opens_undo.sql. Tests (local copy only): supabase/tests/0082-database-tests.sql.

begin;

create table if not exists public.share_link_opens (
  member_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('invite', 'offer')),
  ref text not null check (char_length(ref) between 4 and 20),
  day date not null,
  opens int not null default 0 check (opens >= 0),
  primary key (member_id, kind, ref, day)
);
alter table public.share_link_opens enable row level security;
drop policy if exists share_link_opens_own on public.share_link_opens;
create policy share_link_opens_own on public.share_link_opens for select using (member_id = auth.uid() or public.is_admin());
revoke all on public.share_link_opens from anon, authenticated;
grant select on public.share_link_opens to authenticated;

create or replace function public.share_open_record(p_kind text, p_ref text, p_viewer uuid, p_fingerprint text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Manila')::date;
  owner uuid;
  fresh int;
begin
  if p_kind is null or p_kind not in ('invite', 'offer') or p_ref is null or p_fingerprint is null
     or char_length(p_fingerprint) not between 32 and 128 then raise exception 'bad_input'; end if;
  if p_kind = 'invite' then select id into owner from public.profiles where member_code = upper(p_ref);
  else select member_id into owner from public.share_links where token = p_ref; end if;
  if owner is null or owner = p_viewer then return false; end if;
  if p_kind = 'invite' then p_ref := upper(p_ref); end if;
  if coalesce((select opens from public.share_link_opens where member_id = owner and kind = p_kind and ref = p_ref and day = today), 0) >= 2000 then return false; end if;
  insert into public.ad_metric_seen (fingerprint, seen_on) values (p_fingerprint, today) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 0 then return false; end if;
  insert into public.share_link_opens (member_id, kind, ref, day, opens) values (owner, p_kind, p_ref, today, 1)
  on conflict (member_id, kind, ref, day) do update set opens = share_link_opens.opens + 1;
  return true;
end $$;
revoke all on function public.share_open_record(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.share_open_record(text, text, uuid, text) to service_role;

create or replace function public.share_open_totals()
returns table (kind text, ref text, opens bigint, week_opens bigint)
language sql stable security definer set search_path = public as $$
  select o.kind, o.ref, sum(o.opens)::bigint,
         coalesce(sum(o.opens) filter (where o.day > (now() at time zone 'Asia/Manila')::date - 7), 0)::bigint
  from public.share_link_opens o where o.member_id = auth.uid()
  group by o.kind, o.ref;
$$;
revoke all on function public.share_open_totals() from public, anon;
grant execute on function public.share_open_totals() to authenticated;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.share_link_opens'::regclass;                     -- true
--   b. select count(*) from public.share_link_opens;                                                          -- 0
--   c. select has_function_privilege('anon', 'public.share_open_record(text,text,uuid,text)', 'execute'),
--             has_function_privilege('authenticated', 'public.share_open_record(text,text,uuid,text)', 'execute'),
--             has_function_privilege('anon', 'public.share_open_totals()', 'execute'),
--             has_function_privilege('authenticated', 'public.share_open_totals()', 'execute');               -- false, false, false, true
