\set ON_ERROR_STOP 1
-- 0073 database tests: chat launch switches and the pilot measuring. Proves who can read each row and that a switched-off
-- feature is refused by the database, while plain messages always go and nothing already sent is touched.
-- Run on a LOCAL copy built from migrations 0001-0073, never on the live database. One transaction, rolled back.
-- People (ids ...0073cN):
--   c1 pilot member (FLAME chapter)   c2 ordinary member   c3 admin   c4 pilot member who was removed
--   c5 business owner ("Taal Tapsilog")   c6 customer of that business

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-0000000073' || x)::uuid, x || '73@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['c1','c2','c3','c4','c5','c6']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000073c%';
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000073c3', 'admin');
insert into public.businesses (id, owner_id, name, slug, city, province, sector, published, publication_status, lifecycle_status, risk_level) values
 ('00000000-0000-0000-0000-00000073b001', '00000000-0000-0000-0000-0000000073c5', 'Taal Tapsilog', 'taal-tapsilog-73', 'Taal', 'Batangas', 'Food', true, 'published', 'approved', 'low');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.works(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return true; exception when others then raise notice 'unexpected: %', sqlerrm; return false; end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000073' || u, true); $$;
create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000073' || u)::uuid $$;
-- Change one switch (as the database owner, like the admin screen does through the server).
create or replace function pg_temp.set_switch(n text, v text) returns void language sql as $$
  update public.settings set value = jsonb_set(value, array[n], to_jsonb(v)) where key = 'chat_switches'; $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 0. The starting point is today's chat: every phase on for everyone, measuring off. RLS is on for both new tables.
-- (0074 adds four call switch keys to the same row; they are checked in 0074's own tests.)
select pg_temp.ok((select value - 'voice_calls' - 'call_relay' - 'video_calls' - 'group_calls' from public.settings where key = 'chat_switches')
  = '{"version":1,"live":"everyone","hub":"everyone","comforts":"everyone","groups":"everyone","team":"everyone","languages":"everyone","metrics":"off"}'::jsonb,
  'switches start as today (all phases for everyone, measuring off)');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.chat_pilot_members'::regclass)
              and (select relrowsecurity from pg_class where oid = 'public.chat_pilot_events'::regclass), 'row level security is on for both new tables');
select pg_temp.ok((select is_public from public.settings where key = 'chat_switches'), 'switch row is readable by the app (no secrets in it)');
select set_config('t.msgs_before', (select count(*)::text from public.direct_messages), true);

-- Pilot roster: c1 in, c4 in then removed.
insert into public.chat_pilot_members (user_id, site, place, added_by) values
  (pg_temp.uid('c1'), 'flameph', 'FLAME Batangas chapter', pg_temp.uid('c3')),
  (pg_temp.uid('c4'), 'marketplaceph', 'Lipa Fresh store', pg_temp.uid('c3'));
update public.chat_pilot_members set removed_at = now() where user_id = pg_temp.uid('c4');

set local role authenticated;

-- 1. Who can read the pilot roster.
select pg_temp.as_user('c1');
select pg_temp.ok((select count(*) from public.chat_pilot_members) = 1 and (select user_id from public.chat_pilot_members) = auth.uid(), 'a pilot member sees only their own row');
select pg_temp.as_user('c2');
select pg_temp.ok((select count(*) from public.chat_pilot_members) = 0, 'an ordinary member sees no pilot rows');
select pg_temp.ok(pg_temp.refused($$insert into public.chat_pilot_members (user_id, site, place) values (auth.uid(), 'flameph', 'Me me me')$$, 'permission denied'), 'a member cannot add themselves to the pilot');
select pg_temp.ok(pg_temp.refused($$update public.settings set value = '{}' where key = 'chat_switches'$$, 'permission denied')
  or (select value from public.settings where key = 'chat_switches') <> '{}'::jsonb, 'a member cannot change the switches');
select pg_temp.as_user('c3');
select pg_temp.ok((select count(*) from public.chat_pilot_members) = 2, 'an admin sees the whole roster');
select pg_temp.ok(pg_temp.refused($$insert into public.chat_pilot_members (user_id, site, place) values (auth.uid(), 'flameph', 'Admin row')$$, 'permission denied'), 'even an admin adds people only through the server');

-- 2. The switch check: everyone / pilot / off.
select pg_temp.as_user('c2');
select pg_temp.ok(public.chat_switch_on('groups') and not public.chat_switch_on('metrics'), 'default: groups on, measuring off');
select pg_temp.ok((public.my_chat_switches() ->> 'comforts')::boolean and not (public.my_chat_switches() ->> 'metrics')::boolean, 'my_chat_switches gives the same answer');
reset role; select pg_temp.set_switch('groups', 'pilot'); select pg_temp.set_switch('metrics', 'pilot'); set local role authenticated;
select pg_temp.as_user('c1');
select pg_temp.ok(public.chat_switch_on('groups') and public.chat_switch_on('metrics'), 'pilot switch is on for a pilot member');
select pg_temp.as_user('c2');
select pg_temp.ok(not public.chat_switch_on('groups') and not public.chat_switch_on('metrics'), 'pilot switch is off for everyone else');
select pg_temp.as_user('c4');
select pg_temp.ok(not public.chat_switch_on('groups'), 'pilot switch is off for a removed pilot member');
reset role; select pg_temp.set_switch('groups', 'nonsense'); set local role authenticated;
select pg_temp.as_user('c2');
select pg_temp.ok(public.chat_switch_on('groups'), 'an unknown value falls back to today''s behaviour (on)');
reset role; select pg_temp.set_switch('groups', 'everyone'); set local role authenticated;
set local role anon;
select pg_temp.ok(pg_temp.refused($$select public.chat_switch_on('groups')$$, 'permission denied'), 'anonymous visitors cannot ask the switch check');
select pg_temp.ok(pg_temp.refused($$select public.my_chat_switches()$$, 'permission denied'), 'anonymous visitors cannot read anyone''s switches');
set local role authenticated;

-- 3. Phase 3 switched off: replies, files and reactions refused; plain text still goes; old messages untouched.
select pg_temp.as_user('c1');
select set_config('t.c', public.start_conversation(pg_temp.uid('c2'))::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.c')::uuid, 'Magandang araw! Price of 1 kg longganisa?');
select set_config('t.m1', (select id::text from public.direct_messages where conversation_id = current_setting('t.c')::uuid limit 1), true);
reset role; select pg_temp.set_switch('comforts', 'off'); set local role authenticated;
select pg_temp.as_user('c2');
select pg_temp.ok(pg_temp.works($$insert into public.direct_messages (conversation_id, body) values (current_setting('t.c')::uuid, '₱320 po per kilo')$$), 'plain text still sends with Phase 3 off');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body, reply_to) values (current_setting('t.c')::uuid, 'reply', current_setting('t.m1')::uuid)$$, 'feature_paused'), 'a reply is refused with Phase 3 off');
select pg_temp.ok(pg_temp.refused($$select public.react_message(current_setting('t.m1')::uuid, '👍')$$, 'feature_paused'), 'a reaction is refused with Phase 3 off');
reset role; select pg_temp.set_switch('comforts', 'pilot'); set local role authenticated;
select pg_temp.as_user('c1');
select pg_temp.ok(pg_temp.works($$insert into public.direct_messages (conversation_id, body, reply_to) values (current_setting('t.c')::uuid, 'Sige, 2 kilos', current_setting('t.m1')::uuid)$$), 'with Phase 3 on for the pilot, the pilot member can reply');
select pg_temp.as_user('c2');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body, reply_to) values (current_setting('t.c')::uuid, 'x', current_setting('t.m1')::uuid)$$, 'feature_paused'), '... and the member outside the pilot cannot');
reset role; select pg_temp.set_switch('comforts', 'everyone'); set local role authenticated;
select pg_temp.as_user('c2');
select pg_temp.ok(pg_temp.works($$select public.react_message(current_setting('t.m1')::uuid, '👍')$$), 'back on for everyone: reactions work again');

-- 4. Phase 4 switched off: group messages refused; the group and its old messages stay.
select pg_temp.as_user('c1');
select set_config('t.g', public.create_group_chat('Batangas food sellers', true, 'Prices')::text, true);
insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'Hello group');
reset role; select pg_temp.set_switch('groups', 'off'); set local role authenticated;
select pg_temp.as_user('c1');
select pg_temp.ok(pg_temp.refused($$insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'Still there?')$$, 'feature_paused'), 'a group message is refused with Phase 4 off');
select pg_temp.ok((select count(*) from public.group_messages where group_id = current_setting('t.g')::uuid) = 1, 'the group''s earlier message is still there and readable');
reset role; select pg_temp.set_switch('groups', 'everyone'); set local role authenticated;
select pg_temp.as_user('c1');
select pg_temp.ok(pg_temp.works($$insert into public.group_messages (group_id, body) values (current_setting('t.g')::uuid, 'Back again')$$), 'back on: group messages work again');

-- 5. Phase 5 switched off: staff notes refused, but the owner can still answer the customer (the automatic
--    "took this chat by replying" event must not stop the message).
select pg_temp.as_user('c6');
select set_config('t.bc', public.start_business_chat('00000000-0000-0000-0000-00000073b001')::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.bc')::uuid, 'Open po kayo bukas?');
reset role; select pg_temp.set_switch('team', 'off'); set local role authenticated;
select pg_temp.as_user('c5');
select pg_temp.ok(pg_temp.works($$insert into public.direct_messages (conversation_id, body) values (current_setting('t.bc')::uuid, 'Opo, 6am to 2pm')$$), 'the owner can still answer a customer with Phase 5 off');
select pg_temp.ok(pg_temp.refused($$select public.add_business_note(current_setting('t.bc')::uuid, 'regular customer')$$, 'feature_paused'), 'a staff note is refused with Phase 5 off');
reset role; select pg_temp.set_switch('team', 'everyone'); set local role authenticated;
select pg_temp.as_user('c5');
select pg_temp.ok(pg_temp.works($$select public.add_business_note(current_setting('t.bc')::uuid, 'regular customer')$$), 'back on: staff notes work again');

-- 6. Measuring: only while on, only numbers, nobody (not even the member) reads the rows; admins see the report.
select pg_temp.as_user('c1');
select pg_temp.ok(public.log_chat_events('[{"kind":"arrival","ms":640},{"kind":"arrival","ms":1890},{"kind":"arrival","ms":2600},{"kind":"arrival","code":"no_echo"},{"kind":"send_failed","code":"offline"},{"kind":"unread_check","n1":3,"n2":0,"place":"list"},{"kind":"unread_check","n1":0,"n2":0,"place":"list"}]'::jsonb) = 7, 'a pilot member''s phone can send its timings');
select pg_temp.ok(public.log_chat_events('[{"kind":"complaint","code":"x"},{"kind":"drop table"},{"kind":"arrival","ms":"abc","code":"<script>"},{"kind":"arrival","place":"elsewhere"}]'::jsonb) = 1, 'unknown kinds and places are dropped; bad numbers and codes are cleaned');
select pg_temp.ok((select count(*) from public.chat_pilot_events) = 0, 'a member cannot read their own measuring rows');
select pg_temp.ok(pg_temp.refused($$insert into public.chat_pilot_events (user_id, kind, ms) values (auth.uid(), 'arrival', 1)$$, 'permission denied'), 'no direct writes to the measuring table');
select pg_temp.ok(pg_temp.works($$select public.log_chat_complaint('unread_wrong', 'Says 3 new but nothing is new')$$), 'a pilot member can report a problem');
select pg_temp.ok(pg_temp.refused($$select public.log_chat_complaint('hack', null)$$, 'bad_reason'), 'only the fixed reasons');
select pg_temp.ok(pg_temp.refused($$select public.chat_pilot_report(now() - interval '1 day', now() + interval '1 day')$$, 'not_allowed'), 'a member cannot read the report');
select pg_temp.as_user('c2');
select pg_temp.ok(public.log_chat_events('[{"kind":"arrival","ms":500}]'::jsonb) = 0, 'measuring is off for members outside the pilot (nothing kept)');
select pg_temp.ok(pg_temp.refused($$select public.log_chat_complaint('slow', null)$$, 'feature_paused'), 'and they cannot file a pilot complaint');
select pg_temp.as_user('c3');
select pg_temp.ok((select count(*) from public.chat_pilot_events) = 9, 'an admin can read the measuring rows');
select pg_temp.ok((select count(*) from public.chat_pilot_events where note is not null) = 1 and (select count(*) from public.chat_pilot_events where kind <> 'complaint' and note is not null) = 0, 'only a complaint can carry words');
select set_config('t.r', public.chat_pilot_report(now() - interval '1 day', now() + interval '1 day')::text, true);
select pg_temp.ok((current_setting('t.r')::jsonb ->> 'arrivals')::int = 5 and (current_setting('t.r')::jsonb ->> 'under_2s')::int = 2
  and (current_setting('t.r')::jsonb ->> 'no_echo')::int = 2, 'report counts timed sends; a send that never came back live counts as slow');
select pg_temp.ok((current_setting('t.r')::jsonb ->> 'failed')::int = 1 and (current_setting('t.r')::jsonb -> 'failed_codes' ->> 'offline')::int = 1, 'report counts failed sends by reason');
select pg_temp.ok((current_setting('t.r')::jsonb ->> 'unread_checks')::int = 2 and (current_setting('t.r')::jsonb ->> 'unread_mismatch')::int = 1, 'report finds the unread mismatch');
select pg_temp.ok((current_setting('t.r')::jsonb ->> 'complaints')::int = 1, 'report counts complaints');
reset role; select pg_temp.set_switch('metrics', 'off'); set local role authenticated;
select pg_temp.as_user('c1');
select pg_temp.ok(public.log_chat_events('[{"kind":"arrival","ms":500}]'::jsonb) = 0, 'measuring off: nothing more is kept, even for the pilot');
set local role anon;
select pg_temp.ok(pg_temp.refused($$select public.log_chat_events('[]'::jsonb)$$, 'permission denied'), 'anonymous visitors cannot send timings');
select pg_temp.ok(pg_temp.refused($$select count(*) from public.chat_pilot_events$$, 'permission denied'), 'anonymous visitors cannot read measuring rows');
select pg_temp.ok(pg_temp.refused($$select count(*) from public.chat_pilot_members$$, 'permission denied'), 'anonymous visitors cannot read the roster');

-- 7. Rate limit: at most 600 measuring rows a member per hour (c1 already has 9; 588 more leaves room for 3).
reset role; select pg_temp.set_switch('metrics', 'pilot');
insert into public.chat_pilot_events (user_id, kind, ms, pilot) select pg_temp.uid('c1'), 'arrival', 100, true from generate_series(1, 588);
set local role authenticated;
select pg_temp.as_user('c1');
select pg_temp.ok(public.log_chat_events('[{"kind":"arrival","ms":1},{"kind":"arrival","ms":2},{"kind":"arrival","ms":3},{"kind":"arrival","ms":4},{"kind":"arrival","ms":5}]'::jsonb) = 3, 'the 600-an-hour limit drops the extra rows quietly');

-- 8. Nothing already sent was changed by any switch.
reset role;
select pg_temp.ok((select count(*) from public.direct_messages)::int = current_setting('t.msgs_before')::int + 5, 'every message sent in this test is still there (none removed by a switch)');

rollback;
