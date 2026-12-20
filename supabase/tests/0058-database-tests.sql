\set ON_ERROR_STOP 1
-- 0058 database tests: alerts from NegosyoDepot in member_notifications. Run on a LOCAL copy built from migrations
-- 0001-0058, never on the live database. Everything runs in one transaction and is rolled back.
-- People: A gets alerts, B is another member.

begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000058a1', 'a58@x.test', now()), ('00000000-0000-0000-0000-0000000058a2', 'b58@x.test', now());

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

\echo '--- 1. the server adds a NegosyoDepot alert; the same ref twice adds nothing'
insert into public.member_notifications (user_id, kind, title, body, url, source, ref)
values ('00000000-0000-0000-0000-0000000058a1', 'site', 'NegosyoDepot: new quote', 'On "Bulk coffee beans". Open NegosyoDepot to read it.',
        '/go/negosyodepot?to=%2F%23%2Finbox', 'negosyodepot', 'nd:requirement_quote:1');
insert into public.member_notifications (user_id, kind, title, body, url, source, ref)
values ('00000000-0000-0000-0000-0000000058a1', 'site', 'NegosyoDepot: new quote', null, '/go/negosyodepot', 'negosyodepot', 'nd:requirement_quote:1')
on conflict (user_id, source, ref) do nothing;
select pg_temp.ok((select count(*) = 1 from public.member_notifications where user_id = '00000000-0000-0000-0000-0000000058a1' and ref = 'nd:requirement_quote:1'), 'one row per ref');
insert into public.member_notifications (user_id, kind, title, url) values
 ('00000000-0000-0000-0000-0000000058a1', 'notice', 'FLAME PH notice', '/workspace'),
 ('00000000-0000-0000-0000-0000000058a1', 'notice', 'FLAME PH notice', '/workspace');
select pg_temp.ok((select count(*) = 2 from public.member_notifications where user_id = '00000000-0000-0000-0000-0000000058a1' and ref is null), 'flameph.org notices without a ref are never merged');

\echo '--- 2. bad values are refused'
select pg_temp.ok(pg_temp.fails($$insert into public.member_notifications (user_id, kind, title, url, source, ref)
  values ('00000000-0000-0000-0000-0000000058a1', 'site', 'x', '/x', 'evilsite', 'nd:abcdefgh')$$), 'unknown site refused');
select pg_temp.ok(pg_temp.fails($$insert into public.member_notifications (user_id, kind, title, url, ref)
  values ('00000000-0000-0000-0000-0000000058a1', 'site', 'x', '/x', 'nd:abcdefgh')$$), 'ref without a site refused');
select pg_temp.ok(pg_temp.fails($$insert into public.member_notifications (user_id, kind, title, url, source, ref)
  values ('00000000-0000-0000-0000-0000000058a1', 'site', 'x', '/x', 'negosyodepot', 'bad ref with spaces')$$), 'odd ref refused');
select pg_temp.ok(pg_temp.fails($$insert into public.member_notifications (user_id, kind, title, url, source, ref)
  values ('00000000-0000-0000-0000-0000000058a1', 'site', 'x', 'https://evil.example', 'negosyodepot', 'nd:abcdefgh')$$), 'links must stay on flameph.org');

\echo '--- 3. members read and mark only their own; they cannot write alerts or change source/ref'
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000058a2","role":"authenticated"}', true);
select pg_temp.ok((select count(*) = 0 from public.member_notifications where user_id = '00000000-0000-0000-0000-0000000058a1'), 'B cannot read A''s alerts');
select pg_temp.ok(pg_temp.fails($$insert into public.member_notifications (user_id, kind, title, url, source, ref)
  values ('00000000-0000-0000-0000-0000000058a2', 'site', 'x', '/x', 'negosyodepot', 'nd:abcdefgh')$$), 'members cannot add alerts');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000058a1","role":"authenticated"}', true);
select pg_temp.ok((select count(*) = 3 from public.member_notifications where user_id = '00000000-0000-0000-0000-0000000058a1'), 'A reads own alerts');
select pg_temp.ok(pg_temp.fails($$update public.member_notifications set ref = 'nd:changed1' where ref = 'nd:requirement_quote:1'$$), 'A cannot change ref');
update public.member_notifications set read_at = now() where ref = 'nd:requirement_quote:1';
reset role;
select pg_temp.ok((select read_at is not null from public.member_notifications where ref = 'nd:requirement_quote:1'), 'A can mark it read');

\echo '--- 4. choices, audit log and switch'
insert into public.notification_prefs (user_id) values ('00000000-0000-0000-0000-0000000058a2') on conflict (user_id) do nothing;
select pg_temp.ok((select sites_push and not sites_email from public.notification_prefs where user_id = '00000000-0000-0000-0000-0000000058a2'), 'phone ON, email OFF by default');
select public.ecosystem_log('negosyodepot', '00000000-0000-0000-0000-0000000058a1', 'site_alert', array['title', 'text', 'link'], 'ok', 'added 1');
select pg_temp.ok((select count(*) = 1 from public.ecosystem_access_log where purpose = 'site_alert' and user_id = '00000000-0000-0000-0000-0000000058a1'), 'site_alert is a log purpose');
select pg_temp.ok((select coalesce((value ->> 'alerts')::boolean, true) from public.settings where key = 'ecosystem'), 'alerts switch is on');
rollback;
\echo 'ALL 0058 TESTS PASSED'
