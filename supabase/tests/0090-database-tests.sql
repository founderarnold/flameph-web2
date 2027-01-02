\set ON_ERROR_STOP 1
-- 0090 database tests: only the person being called, only in a care circle chat, only while it rings.
-- Run on a LOCAL copy built from migrations 0001-0090, never on the live database. One transaction, rolled back.
begin;
create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000090' || lpad(u, 4, '0'))::uuid $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.rings(u text) returns bigint language sql as $$ select count(*) from public.care_ringing(pg_temp.uid(u)) $$;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select pg_temp.uid(x), x || '90@x.test', now(), '{}', now() - interval '30 days' from unnest(array['f1','f2']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3) where id in (pg_temp.uid('f1'), pg_temp.uid('f2'));
select public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f2'), 'care-' || repeat('b', 40), false);
set local session_replication_role = replica; -- the calling rules have their own tests (0074, 0075)
insert into public.calls (conversation_id, caller_id, callee_id) select conversation_id, pg_temp.uid('f1'), pg_temp.uid('f2') from public.care_links where ref = 'care-' || repeat('b', 40);
select pg_temp.ok((select ref from public.care_ringing(pg_temp.uid('f2'))) = 'care-' || repeat('b', 40), 'A1 the person being called');
select pg_temp.ok(pg_temp.rings('f1') = 0, 'A2 not the caller');
update public.calls set started_at = now() - interval '2 minutes' where callee_id = pg_temp.uid('f2');
select pg_temp.ok(pg_temp.rings('f2') = 0, 'A3 not an old call that never ended');
update public.calls set started_at = now(), answered_at = now(), status = 'connected' where callee_id = pg_temp.uid('f2');
select pg_temp.ok(pg_temp.rings('f2') = 0, 'A4 not an answered call');
update public.calls set answered_at = null, status = 'ringing' where callee_id = pg_temp.uid('f2');
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('f2'), pg_temp.uid('f1'));
select pg_temp.ok(pg_temp.rings('f2') = 0, 'A5 not from a blocked member');
delete from public.member_blocks where blocker_id = pg_temp.uid('f2'); delete from public.care_links where ref = 'care-' || repeat('b', 40);
select pg_temp.ok(pg_temp.rings('f2') = 0, 'A6 not outside a care circle: WeCare learns nothing about other calls');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.care_ringing(uuid)', 'execute') and not has_function_privilege('anon', 'public.care_ringing(uuid)', 'execute'), 'A7 members cannot ask');
rollback;
