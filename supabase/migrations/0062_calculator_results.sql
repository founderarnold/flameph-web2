-- 0062: Calculators Plus, saved calculator results (owner approval, 21 Dec 2026).
--
-- Why: members who have earned 100 reward points in total unlock Calculators Plus: they can save a calculator's result to
-- their FLAME PH account, compare up to 3 side by side, and share one as a link with a FLAME PH picture. The calculators
-- themselves stay free for every member and keep saving on the device as before.
--
-- Additive only. Nothing is deleted or changed.
--   1. calculator_results: one saved result. Members read, add and remove only their own rows. Adding one needs 100
--      points earned in total (member_points(), so spending points never takes the right away) and is limited to 60
--      saved results per member.
--   2. A member chooses to share one result: `shared` becomes true and the result's page (/calc/r/<id>) and its picture
--      show it to anyone with the link. Only the numbers and the calculator's name are shown, never the member's email.
--   3. share_calculator_result(id, on): the owner turns sharing on or off (members have no other way to update a row).
--
-- Undo: supabase/rollback/0062_calculator_results_undo.sql. Tests (local copy only): supabase/tests/0062-database-tests.sql.

begin;

create table if not exists public.calculator_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  calculator text not null check (calculator ~ '^[a-z][a-z-]{1,40}$'),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  lang text not null default 'tl' check (lang in ('tl', 'en')),
  inputs jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object' and pg_column_size(inputs) <= 8000),
  outputs jsonb not null default '{}'::jsonb check (jsonb_typeof(outputs) = 'object' and pg_column_size(outputs) <= 8000),
  shared boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists calculator_results_user on public.calculator_results (user_id, created_at desc);

alter table public.calculator_results enable row level security;
revoke all on public.calculator_results from anon, authenticated;
grant select, insert, delete on public.calculator_results to authenticated;

drop policy if exists calculator_results_own_read on public.calculator_results;
create policy calculator_results_own_read on public.calculator_results for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists calculator_results_own_delete on public.calculator_results;
create policy calculator_results_own_delete on public.calculator_results for delete using (user_id = auth.uid());
-- Calculators Plus: 100 points earned in total, and at most 60 saved results.
drop policy if exists calculator_results_plus_add on public.calculator_results;
create policy calculator_results_plus_add on public.calculator_results for insert
  with check (user_id = auth.uid() and shared = false
    and coalesce((select p.earned from public.member_points(auth.uid()) p), 0) >= 100
    and (select count(*) from public.calculator_results c where c.user_id = auth.uid()) < 60);

create or replace function public.share_calculator_result(p_id uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  update public.calculator_results set shared = coalesce(p_on, false) where id = p_id and user_id = me;
  if not found then raise exception 'not_allowed'; end if;
  return coalesce(p_on, false);
end $$;
revoke all on function public.share_calculator_result(uuid, boolean) from public, anon;
grant execute on function public.share_calculator_result(uuid, boolean) to authenticated;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.calculator_results'::regclass;                -- true
--   b. select has_table_privilege('anon', 'public.calculator_results', 'select');                          -- false
--   c. select count(*) from pg_policies where tablename = 'calculator_results';                             -- 3
