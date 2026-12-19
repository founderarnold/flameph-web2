\set ON_ERROR_STOP 1
-- 0057 database tests: the badge answer reports FLAME PH accredited partners. Run on a LOCAL copy built from
-- migrations 0001-0057, never on the live database. Everything runs in one transaction and is rolled back.
-- People: P accredited supplier, S suspended partner, M member (not a partner), C accredited but consent 3 off, N new account.
-- member_reputation() is replaced inside the transaction so every member has 2 counted records: these tests are about
-- the partner fields, not the record rules (0022/0025 tests cover those).

begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000057a1', 'p57@x.test', now()), ('00000000-0000-0000-0000-0000000057a2', 's57@x.test', now()),
 ('00000000-0000-0000-0000-0000000057a3', 'm57@x.test', now()), ('00000000-0000-0000-0000-0000000057a4', 'c57@x.test', now()),
 ('00000000-0000-0000-0000-0000000057a5', 'n57@x.test', now());
update public.profiles set status = 'active', created_at = now() - interval '1 year' where id::text like '00000000-0000-0000-0000-0000000057a%';
update public.profiles set created_at = now() - interval '1 month' where id = '00000000-0000-0000-0000-0000000057a5';
insert into public.member_consents (user_id, consent_key, granted, policy_version, source)
select u, k, not (u = '00000000-0000-0000-0000-0000000057a4' and k = 'ecosystem_badge'), '1.0', 'settings'
from unnest(array['00000000-0000-0000-0000-0000000057a1', '00000000-0000-0000-0000-0000000057a2', '00000000-0000-0000-0000-0000000057a3',
                  '00000000-0000-0000-0000-0000000057a4', '00000000-0000-0000-0000-0000000057a5']::uuid[]) u,
     unnest(array['records', 'ecosystem_badge']) k;
insert into public.partner_profiles (user_id, legal_name, categories, status) values
 ('00000000-0000-0000-0000-0000000057a1', 'P Foods', array['supplier', 'toll_manufacturer'], 'accredited'),
 ('00000000-0000-0000-0000-0000000057a2', 'S Trading', array['supplier'], 'suspended'),
 ('00000000-0000-0000-0000-0000000057a4', 'C Goods', array['service_provider'], 'accredited'),
 ('00000000-0000-0000-0000-0000000057a5', 'N Goods', array['supplier'], 'accredited');
insert into public.ecosystem_links (client, user_id, sub)
select 'negosyodepot', id, ('57000000-0000-0000-0000-0000000000' || right(id::text, 2))::uuid
from auth.users where id::text like '00000000-0000-0000-0000-0000000057a%';
insert into public.settings (key, value) values ('ecosystem', '{"badges": true}')
on conflict (key) do update set value = coalesce(public.settings.value, '{}'::jsonb) || '{"badges": true}';

create or replace function public.member_reputation(uid uuid)
returns table (counted int, confirmed int, rating_avg numeric, rating_count int, tags jsonb, categories jsonb, vetted boolean)
language sql stable as $$ select 2, 2, null::numeric, 0, '{}'::jsonb, '{}'::jsonb, false $$;

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create temp table b as select * from public.ecosystem_badges('negosyodepot', array(
  select ('57000000-0000-0000-0000-0000000000' || x)::uuid from unnest(array['a1', 'a2', 'a3', 'a4', 'a5']) x));

\echo '--- 1. accredited partners are reported, with their roles'
select pg_temp.ok((select shown and accredited and partner_roles = array['supplier', 'toll_manufacturer'] from b where sub::text like '%a1'), 'accredited supplier: accredited, roles supplier + toll_manufacturer');
\echo '--- 2. suspended partners and ordinary members are not'
select pg_temp.ok((select shown and accredited = false and partner_roles = '{}' from b where sub::text like '%a2'), 'suspended partner: not accredited, no roles');
select pg_temp.ok((select shown and accredited = false and partner_roles = '{}' from b where sub::text like '%a3'), 'ordinary member: not accredited');
\echo '--- 3. the old rules still hide everything'
select pg_temp.ok((select not shown and accredited is null and partner_roles is null from b where sub::text like '%a4'), 'consent 3 off: hidden, accreditation not sent');
select pg_temp.ok((select not shown and accredited is null and partner_roles is null from b where sub::text like '%a5'), 'account under 3 months: hidden, accreditation not sent');
\echo '--- 4. the audit log names the new fields'
select pg_temp.ok((select fields @> array['accredited', 'partner_roles'] from public.ecosystem_access_log
  where user_id = '00000000-0000-0000-0000-0000000057a1' and purpose = 'badge_check' order by id desc limit 1), 'log lists accredited and partner_roles');
select pg_temp.ok((select fields = '{}' and reason = 'consent_off' from public.ecosystem_access_log
  where user_id = '00000000-0000-0000-0000-0000000057a4' and purpose = 'badge_check' order by id desc limit 1), 'hidden badge logs no fields');
\echo '--- 5. only the server can call it'
select pg_temp.ok(not has_function_privilege('authenticated', 'public.ecosystem_badges(text, uuid[])', 'execute'), 'members cannot call it');
select pg_temp.ok(not has_function_privilege('anon', 'public.ecosystem_badges(text, uuid[])', 'execute'), 'visitors cannot call it');
select pg_temp.ok(has_function_privilege('service_role', 'public.ecosystem_badges(text, uuid[])', 'execute'), 'the server can');
rollback;
\echo 'ALL 0057 TESTS PASSED'
