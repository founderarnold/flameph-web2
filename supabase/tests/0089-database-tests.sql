\set ON_ERROR_STOP 1
-- 0089 database tests: WeCare care circles are connected once, by the server only. Everyone else keeps today's rules.
-- Run on a LOCAL copy built from migrations 0001-0089, never on the live database. One transaction, rolled back.
-- People: f1 relative, f2 patient, f3 outsider, f4 pending friend of f1, f6 blocked by f1, f7 suspended, f8 had messaged f1 (a request).
begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-00000089' || lpad(x, 4, '0'))::uuid, x || '89@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['f1','f2','f3','f4','f5','f6','f7','f8']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 3), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-00000089%';
update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000008900f7';

create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000089' || lpad(u, 4, '0'))::uuid $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when u = '' then '' else pg_temp.uid(u)::text end, true); $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;

create or replace function pg_temp.friends(a text, b text) returns boolean language sql security definer as $$ select public.are_friends(pg_temp.uid(a), pg_temp.uid(b)) $$;
create or replace function pg_temp.accepted(a text, b text) returns bigint language sql security definer as $$
  select count(*) from public.conversation_settings s join public.conversations c on c.id = s.conversation_id
  where c.member_a = least(pg_temp.uid(a), pg_temp.uid(b)) and c.member_b = greatest(pg_temp.uid(a), pg_temp.uid(b)) and s.accepted_at is not null $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('f1'), pg_temp.uid('f6'));
insert into public.friendships (requester_id, addressee_id) values (pg_temp.uid('f4'), pg_temp.uid('f1'));

-- A. Locked: members cannot connect anyone, read the pairs or read someone's numbers.
select pg_temp.ok((select bool_and(not has_function_privilege(r, f, 'execute')) from unnest(array['anon','authenticated']) r,
  unnest(array['public.connect_care_pair(uuid, uuid, text, boolean)','public.care_unread(uuid)']) f), 'A1 only the server connects and counts');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.care_links', 'select') and not has_table_privilege('anon', 'public.care_links', 'select')
  and (select relrowsecurity from pg_class where oid = 'public.care_links'::regclass), 'A2 pairs are private');
select pg_temp.ok(not has_function_privilege('anon', 'public.take_care_call(uuid)', 'execute'), 'A3 visitors cannot take a call');

-- B. A care circle is connected: friends, accepted on both sides, one chat, calls allowed by the chat rule.
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f2'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = 'connected', 'B1 connected');
select pg_temp.ok(pg_temp.friends('f1','f2') and pg_temp.accepted('f1','f2') = 2, 'B2 friends, nothing to accept');
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f2'), pg_temp.uid('f1'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = 'unchanged', 'B3 the other way round is the same pair');
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f4'), 'care-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') = 'connected' and pg_temp.friends('f1','f4'), 'B4 a waiting friend request is accepted');
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f3'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = 'invalid', 'B5 a code belongs to one pair');
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f6'), 'care-cccccccccccccccccccccccccccccccccccccccc') = 'blocked' and not pg_temp.friends('f1','f6') and pg_temp.accepted('f1','f6') = 0, 'B6 a block wins');
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f7'), 'care-dddddddddddddddddddddddddddddddddddddddd') = 'not_active', 'B7 a suspended member is not connected');
select pg_temp.as_user('f8');
select public.start_conversation(pg_temp.uid('f1')) is not null;
select pg_temp.as_user('');
select pg_temp.ok(pg_temp.accepted('f1','f8') = 0 and not pg_temp.friends('f1','f8'), 'B8 other members still start with a request');

-- C. The same chat opens for both, and for nobody else.
set local role authenticated;
select pg_temp.as_user('f1'); create temp table got as select public.start_linked_chat('wecare', 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') as id;
select pg_temp.as_user('f2'); select pg_temp.ok((select public.start_linked_chat('wecare', 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = id from got), 'C1 one chat for both');
select pg_temp.as_user('f3'); select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('wecare', 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$$, 'not_in_chat'), 'C2 an outsider cannot open it');

-- D. New message numbers.
select pg_temp.as_user('f1'); insert into public.direct_messages (conversation_id, body) select id, 'Hello' from got;
reset role; select pg_temp.as_user('');
select pg_temp.ok((select unread from public.care_unread(pg_temp.uid('f2'))) = 1 and not exists (select 1 from public.care_unread(pg_temp.uid('f1'))), 'D1 one new message for the other person, none for the sender');
set local role authenticated; select pg_temp.as_user('f2'); select public.mark_conversation_read((select id from got)); reset role; select pg_temp.as_user('');

-- E. A tap on Call rings once, for the person who tapped, and not after two minutes.
select public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f2'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', true);
set local role authenticated;
select pg_temp.as_user('f2'); select pg_temp.ok(not public.take_care_call((select id from got)), 'E1 not for the person being called');
select pg_temp.as_user('f1'); select pg_temp.ok(public.take_care_call((select id from got)), 'E2 yes for the person who tapped');
select pg_temp.ok(not public.take_care_call((select id from got)), 'E3 only once');
reset role; select pg_temp.as_user('');
select public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f2'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', true); update public.care_links set call_at = now() - interval '3 minutes';
set local role authenticated; select pg_temp.as_user('f1'); select pg_temp.ok(not public.take_care_call((select id from got)), 'E4 not later');

-- F. Unfriending is respected, and a later block closes the chat.
delete from public.friendships where pg_temp.uid('f2') in (requester_id, addressee_id);
reset role; select pg_temp.as_user('');
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f2'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = 'unchanged' and not pg_temp.friends('f1','f2'), 'F1 never made friends again');
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('f2'), pg_temp.uid('f1'));
select pg_temp.ok(public.connect_care_pair(pg_temp.uid('f1'), pg_temp.uid('f2'), 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') = 'blocked', 'F2 blocked later');
set local role authenticated; select pg_temp.as_user('f1');
select pg_temp.ok(pg_temp.refused($$select public.start_linked_chat('wecare', 'care-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$$, 'blocked'), 'F3 and the chat does not open');
reset role;
rollback;
