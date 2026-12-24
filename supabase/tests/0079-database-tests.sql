\set ON_ERROR_STOP 1
-- 0079 database tests: partner-site chat links open the FLAME PH chat with the same person.
-- Run on a LOCAL copy built from migrations 0001-0079, never on the live database. One transaction, rolled back.
-- People (ids ...0079fN): f1 buyer, f2 shop owner (same MarketplacePH chat), f3 someone from another business,
-- f4 branch staff A and f5 branch staff B (a team chat with f1), f6 blocked by f1, f7 suspended.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000079' || lpad(x, 4, '0'))::uuid, x || '79@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['f1','f2','f3','f4','f5','f6','f7']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000079%';
update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000007900f7';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000079' || lpad(u, 4, '0'))::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else pg_temp.uid(u)::text end, true); $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.row(u text, src text, r text) returns void language sql security definer as $$
  insert into public.linked_threads (user_id, source, ref, kind, title, path, unread, last_at)
  values (pg_temp.uid(u), src, r, 'shop', 'Rice cooker', '/messages/' || gen_random_uuid(), 0, now()) $$;
create or replace function pg_temp.conv(i uuid) returns public.conversations language sql security definer as $$ select * from public.conversations where id = i $$;
create or replace function pg_temp.nconv() returns bigint language sql security definer as $$ select count(*) from public.conversations $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.row('f1', 'marketplaceph', 'shop:aaaaaaaa-1111');
select pg_temp.row('f2', 'marketplaceph', 'shop:aaaaaaaa-1111');
select pg_temp.row('f3', 'marketplaceph', 'shop:bbbbbbbb-2222');
select pg_temp.row('f1', 'managerspizza', 'branch:cccccccc-3333');
select pg_temp.row('f4', 'managerspizza', 'branch:cccccccc-3333');
select pg_temp.row('f5', 'managerspizza', 'branch:cccccccc-3333');
select pg_temp.row('f1', 'negosyodepot', 'deal_room:dddddddd-4444');
select pg_temp.row('f6', 'negosyodepot', 'deal_room:dddddddd-4444');
select pg_temp.row('f7', 'marketplaceph', 'shop:eeeeeeee-5555');
select pg_temp.row('f1', 'marketplaceph', 'shop:eeeeeeee-5555');
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('f1'), pg_temp.uid('f6'));

-- A. What was added, and that it stays locked.
select pg_temp.ok(has_function_privilege('authenticated', 'public.start_linked_chat(text, text)', 'execute'), 'A1 signed-in members can use it');
select pg_temp.ok(not has_function_privilege('anon', 'public.start_linked_chat(text, text)', 'execute'), 'A2 visitors cannot');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.linked_threads'::regclass), 'A3 row level security still ON for linked chats');
select pg_temp.ok(exists (select 1 from pg_indexes where indexname = 'linked_threads_source_ref'), 'A4 lookup index added');

-- B. The two people in the same chat get the same FLAME PH chat.
set local role authenticated;
select pg_temp.as_user('f1');
create temp table got as select public.start_linked_chat('marketplaceph', 'shop:aaaaaaaa-1111') as id;
select pg_temp.ok((select (pg_temp.conv(id)).member_a in (pg_temp.uid('f1'), pg_temp.uid('f2')) and (pg_temp.conv(id)).member_b in (pg_temp.uid('f1'), pg_temp.uid('f2')) from got), 'B1 buyer opens a FLAME PH chat with the shop owner');
select pg_temp.as_user('f2');
select pg_temp.ok((select public.start_linked_chat('marketplaceph', 'shop:aaaaaaaa-1111') = id from got), 'B2 the shop owner opens the SAME chat (no second copy)');
select pg_temp.as_user('f1');
select pg_temp.ok((select public.start_linked_chat('marketplaceph', 'shop:aaaaaaaa-1111') = id from got), 'B3 opening it again gives the same chat');
create or replace function pg_temp.accepted(i uuid) returns bigint language sql security definer as $$ select count(*) from public.conversation_settings where conversation_id = i and accepted_at is not null $$;
grant execute on function pg_temp.accepted(uuid) to authenticated;
select pg_temp.ok((select pg_temp.accepted(id) = 0 from got), 'B4 nobody is marked accepted (normal message request)');

-- C. Everyone else is refused, and nothing is created.
create temp table n0 as select pg_temp.nconv() as n;
select pg_temp.as_user('f3');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('marketplaceph', 'shop:aaaaaaaa-1111')$$, 'not_in_chat'), 'C1 someone from another business cannot open it');
select pg_temp.as_user('f1');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('marketplaceph', 'shop:bbbbbbbb-2222')$$, 'not_in_chat'), 'C2 a member cannot open a chat they are not in');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('managerspizza', 'branch:cccccccc-3333')$$, 'no_partner'), 'C3 a branch team chat (more than one person) has no single person to open');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('negosyodepot', 'deal_room:dddddddd-4444')$$, 'blocked'), 'C4 blocked people stay blocked');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('marketplaceph', 'shop:eeeeeeee-5555')$$, 'not_found'), 'C5 a suspended member cannot be reached');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('othersite', 'shop:aaaaaaaa-1111')$$, 'not_in_chat'), 'C6 unknown site refused');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('marketplaceph', 'x'' or 1=1 --')$$, 'not_in_chat'), 'C7 odd chat ids refused');
select pg_temp.as_user('');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('marketplaceph', 'shop:aaaaaaaa-1111')$$, 'not_signed_in'), 'C8 signed out refused');
select pg_temp.ok((select pg_temp.nconv() = n from n0), 'C9 no chat was created by any refused try');
reset role;
rollback;
