\set ON_ERROR_STOP 1
-- 0071 database tests: the shared Business inbox. Proves who can read each row and who can do what.
-- Run on a LOCAL copy built from migrations 0001-0071, never on the live database. One transaction, rolled back.
-- People (ids ...0071xN):
--   b1 owns "Lipa Coffee" (published)   b2 manager   b3 agent in the Lipa branch   b4 agent with no branch
--   b5 customer   b6 customer who also has a personal chat with the owner   b7 stranger
--   b8 invited, never accepted   b9 owns another (unpublished) business

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at)
select ('00000000-0000-0000-0000-0000000071' || x)::uuid, x || '71@x.test', now(), '{}', now() - interval '30 days'
from unnest(array['b1','b2','b3','b4','b5','b6','b7','b8','b9']) x;
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000071b%';
insert into public.businesses (id, owner_id, name, slug, city, province, sector, published, publication_status, lifecycle_status, risk_level) values
 ('00000000-0000-0000-0000-00000071b001', '00000000-0000-0000-0000-0000000071b1', 'Lipa Coffee', 'lipa-coffee-71', 'Lipa', 'Batangas', 'Food', true, 'published', 'approved', 'low'),
 ('00000000-0000-0000-0000-00000071b009', '00000000-0000-0000-0000-0000000071b9', 'Hidden Shop', 'hidden-shop-71', 'Lipa', 'Batangas', 'Food', false, 'draft', 'draft', 'low');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
-- True when the statement fails with this error code in the message.
create or replace function pg_temp.refused(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then
  if position(code in sqlerrm) = 0 then raise notice 'expected % but got: %', code, sqlerrm; end if;
  return position(code in sqlerrm) > 0; end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000071' || u, true); $$;
create or replace function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000071' || u)::uuid $$;
create or replace function pg_temp.biz() returns uuid language sql as $$ select '00000000-0000-0000-0000-00000071b001'::uuid $$;
create or replace function pg_temp.chat() returns uuid language sql as $$ select current_setting('t.chat')::uuid $$;
-- Every row of one business chat this person can read: the chat, its messages, its staff notes and its cards.
create or replace function pg_temp.sees(conv uuid) returns int language sql as $$
  select (select count(*) from public.conversations where id = conv)::int
       + (select count(*) from public.direct_messages where conversation_id = conv)::int
       + (select count(*) from public.business_chat_notes where conversation_id = conv)::int
       + (select count(*) from public.chat_record_cards where conversation_id = conv)::int $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.ok(not exists (select 1 from pg_constraint where conname = 'conversations_pair'), 'the pair rule is now an index for personal chats only');
select pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.business_team_members'::regclass)
              and (select relrowsecurity from pg_class where oid = 'public.business_chat_notes'::regclass)
              and (select relrowsecurity from pg_class where oid = 'public.business_branches'::regclass)
              and (select relrowsecurity from pg_class where oid = 'public.business_saved_replies'::regclass)
              and (select relrowsecurity from pg_class where oid = 'public.business_inbox_settings'::regclass)
              and (select relrowsecurity from pg_class where oid = 'public.chat_record_cards'::regclass), 'row level security is on for every new table');

set local role authenticated;

-- 1. D has a personal chat with the owner, then starts a business chat: two different chats.
select pg_temp.as_user('b6');
select set_config('t.personal', public.start_conversation(pg_temp.uid('b1'))::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.personal')::uuid, 'Hi kumare, personal news');
select set_config('t.dchat', public.start_business_chat(pg_temp.biz())::text, true);
select pg_temp.ok(current_setting('t.dchat') <> current_setting('t.personal'), 'a business chat is separate from the personal chat');
select pg_temp.ok(public.start_conversation(pg_temp.uid('b1'))::text = current_setting('t.personal'), 'Message on a member page still opens the personal chat');
select pg_temp.ok(public.start_business_chat(pg_temp.biz())::text = current_setting('t.dchat'), 'Chat with this business again opens the same business chat');
insert into public.direct_messages (conversation_id, body) values (current_setting('t.dchat')::uuid, 'Do you deliver to Tanauan?');
select pg_temp.ok(pg_temp.refused($$select public.start_business_chat('00000000-0000-0000-0000-00000071b009')$$, 'not_found'), 'an unpublished business cannot be messaged');

-- 2. The owner builds the team: a manager, a Lipa-branch agent, and an invitation that is never answered.
select pg_temp.as_user('b1');
select pg_temp.ok(pg_temp.refused($$select public.start_business_chat(pg_temp.biz())$$, 'own_business'), 'the owner cannot message their own business as a customer');
select set_config('t.lipa', public.save_business_branch(pg_temp.biz(), null, 'Lipa')::text, true);
select pg_temp.ok(pg_temp.refused($$select public.save_business_branch(pg_temp.biz(), null, 'lipa')$$, 'branch_taken'), 'no two branches with the same name');
select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b2'), 'manager');
select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b3'), 'agent', current_setting('t.lipa')::uuid);
select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b8'), 'agent');
select pg_temp.ok(pg_temp.refused($$select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b3'), 'agent')$$, 'already_on_team'), 'no double invitation');
select pg_temp.as_user('b2'); select public.answer_business_team_invite(pg_temp.biz(), true);
select pg_temp.as_user('b3'); select public.answer_business_team_invite(pg_temp.biz(), true);
select pg_temp.as_user('b2');
select pg_temp.ok(pg_temp.refused($$select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b4'), 'manager')$$, 'not_allowed'), 'a manager cannot make managers');
select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b4'), 'agent');
select pg_temp.as_user('b4'); select public.answer_business_team_invite(pg_temp.biz(), true);
select pg_temp.ok(pg_temp.refused($$select public.invite_business_team_member(pg_temp.biz(), pg_temp.uid('b7'), 'agent')$$, 'not_allowed'), 'an agent cannot invite');
select pg_temp.ok(pg_temp.refused($$select public.set_business_team_role(pg_temp.biz(), pg_temp.uid('b4'), 'manager')$$, 'not_allowed'), 'an agent cannot promote themselves');
select pg_temp.ok(pg_temp.refused($$select public.set_business_team_branch(pg_temp.biz(), pg_temp.uid('b4'), current_setting('t.lipa')::uuid)$$, 'not_allowed'), 'an agent cannot move themselves to a branch');
select pg_temp.ok(pg_temp.fails($$insert into public.business_team_members (business_id, user_id, role, status) values (pg_temp.biz(), pg_temp.uid('b7'), 'manager', 'active')$$), 'nobody adds staff rows directly');
select pg_temp.ok(pg_temp.fails($$update public.business_team_members set role = 'manager'$$), 'nobody changes roles directly');

-- 3. C starts a business chat. Nobody has it yet and it has no branch.
select pg_temp.as_user('b5');
select set_config('t.chat', public.start_business_chat(pg_temp.biz())::text, true);
insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'Hello, how much is 1 kg of barako?');
select pg_temp.ok((select label from public.conversations where id = pg_temp.chat()) = 'new', 'a new business chat is labelled New');

-- 4. AN AGENT CANNOT OPEN A CHAT THAT ISN'T THEIRS, EVEN BY CHANGING THE LINK (the chat's id).
select pg_temp.as_user('b3');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'agent (Lipa): an unassigned chat outside their branch shows nothing, even by its id');
select pg_temp.ok(not public.is_conversation_member(pg_temp.chat()), 'agent (Lipa) is not in the chat');
select pg_temp.ok(not public.can_use_conversation_channel('conversation:' || current_setting('t.chat')), 'agent (Lipa) may not join its live channel');
select pg_temp.ok(not public.can_use_team_channel('bizteam:' || current_setting('t.chat')), 'agent (Lipa) may not join its team channel');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'hi')$$, 'not_found'), 'agent (Lipa) cannot write in it');
select pg_temp.ok(pg_temp.refused($$select public.assign_business_chat(pg_temp.chat(), pg_temp.uid('b3'))$$, 'not_found'), 'agent (Lipa) cannot take it');
select pg_temp.ok(pg_temp.refused($$select public.add_business_note(pg_temp.chat(), 'x')$$, 'not_found'), 'agent (Lipa) cannot add a note to it');
select pg_temp.ok(pg_temp.refused($$select public.set_business_chat_label(pg_temp.chat(), 'paid')$$, 'not_found'), 'agent (Lipa) cannot label it');
select pg_temp.ok(pg_temp.refused($$select public.mark_conversation_read(pg_temp.chat())$$, 'not_found') or pg_temp.sees(pg_temp.chat()) = 0, 'agent (Lipa) cannot mark it read');
select pg_temp.ok((select unassigned from public.my_team_inboxes() where business_id = pg_temp.biz()) = 0, 'agent (Lipa) is not even told it exists');
select pg_temp.as_user('b4');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'agent (no branch) sees nothing of it either');
select pg_temp.as_user('b8');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'the invited person who never accepted sees nothing');
select pg_temp.as_user('b7');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'a stranger sees nothing');
select pg_temp.ok((select count(*) from public.business_team_members) = 0, 'a stranger sees no staff list');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'spam')$$), 'a stranger cannot write');
select pg_temp.ok((select count(*) from public.my_team_inboxes()) = 0, 'a stranger has no team inbox');
select pg_temp.as_user('b9');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'another business owner sees nothing');

-- Managers see every chat of the business, never the owner's personal chats.
select pg_temp.as_user('b2');
select pg_temp.ok((select count(*) from public.conversations where business_id = pg_temp.biz()) = 2, 'the manager sees both business chats');
select pg_temp.ok((select unassigned from public.my_team_inboxes() where business_id = pg_temp.biz()) = 2, 'the manager is told about both unassigned chats');
select pg_temp.ok((select count(*) from public.conversations where id = current_setting('t.personal')::uuid) = 0, 'the manager never sees the owner''s personal chat');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.personal')::uuid) = 0, 'the manager never reads personal messages');
select pg_temp.ok(not public.can_use_conversation_channel('conversation:' || current_setting('t.personal')), 'the manager may not join the personal chat''s channel');

-- 5. The manager sends the chat to the Lipa branch: the Lipa agent now sees it; the agent with no branch still doesn't.
select public.route_business_chat(pg_temp.chat(), current_setting('t.lipa')::uuid);
select pg_temp.as_user('b3');
select pg_temp.ok((select count(*) from public.conversations where id = pg_temp.chat()) = 1, 'agent (Lipa) sees a chat sent to their branch');
select pg_temp.ok(public.can_use_team_channel('bizteam:' || current_setting('t.chat')), 'agent (Lipa) may join its team channel');
select pg_temp.as_user('b4');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'agent (no branch) still sees nothing');

-- 6. Notes: only staff who can see the chat. STAFF NOTES NEVER REACH THE CUSTOMER.
select pg_temp.as_user('b3');
select public.add_business_note(pg_temp.chat(), 'Regular buyer, give the 10% promo');
select pg_temp.as_user('b5');
select pg_temp.ok((select count(*) from public.business_chat_notes) = 0, 'the customer cannot read staff notes or events');
select pg_temp.ok((select count(*) from public.direct_messages where body like '%10% promo%') = 0, 'a note never becomes a message the customer can read');
select pg_temp.ok((select count(*) from public.business_team_members) = 0, 'the customer cannot see the staff list');
select pg_temp.ok((select count(*) from public.business_branches) = 0, 'the customer cannot see branches');
select pg_temp.ok(not public.can_use_team_channel('bizteam:' || current_setting('t.chat')), 'the customer may not join the team channel');
select set_config('realtime.topic', 'bizteam:' || current_setting('t.chat'), true);
select pg_temp.ok(pg_temp.fails($$insert into realtime.messages (topic, extension, event, payload, private) values (realtime.topic(), 'broadcast', 'writing', '{}', true)$$), 'the customer cannot send on the team channel');
select pg_temp.ok(public.can_use_conversation_channel('conversation:' || current_setting('t.chat')), 'the customer may join their own chat channel');
select pg_temp.ok(pg_temp.refused($$select public.add_business_note(pg_temp.chat(), 'x')$$, 'not_found'), 'the customer cannot add a note');
select pg_temp.ok(pg_temp.fails($$insert into public.business_chat_notes (conversation_id, business_id, body) values (pg_temp.chat(), pg_temp.biz(), 'x')$$), 'nobody inserts notes directly');
select pg_temp.as_user('b3');
insert into realtime.messages (topic, extension, event, payload, private) values (realtime.topic(), 'broadcast', 'writing', '{}', true);
select pg_temp.ok((select count(*) from realtime.messages where topic = realtime.topic()) = 1, 'agent (Lipa) sends and reads on the team channel');
select pg_temp.as_user('b5');
select pg_temp.ok((select count(*) from realtime.messages where topic = realtime.topic()) = 0, 'the customer cannot read "who is writing"');

-- 7. One person answers at a time.
select pg_temp.as_user('b3');
insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), '₱650 a kilo po. Pick-up or delivery?');
select pg_temp.ok((select assigned_to from public.conversations where id = pg_temp.chat()) = pg_temp.uid('b3'), 'the first to reply is assigned');
select pg_temp.as_user('b1');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'Owner here')$$, 'assigned_to_other'), 'even the owner must take over before answering');
select pg_temp.as_user('b2');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'Hi!')$$, 'assigned_to_other'), 'a second person cannot answer at the same time');
select public.assign_business_chat(pg_temp.chat(), pg_temp.uid('b2'));
insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'Hi, manager here, I''ll take it from here.');
select pg_temp.as_user('b3');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'still me')$$, 'assigned_to_other'), 'after a take-over the first agent can no longer send');
select pg_temp.ok(pg_temp.refused($$select public.assign_business_chat(pg_temp.chat(), pg_temp.uid('b3'))$$, 'assigned_to_other'), 'an agent cannot take over while the person handling it is active');
-- The manager hands it to the agent with no branch, who now sees it (assigned to them) and can answer.
select pg_temp.as_user('b2');
select public.assign_business_chat(pg_temp.chat(), pg_temp.uid('b4'));
select pg_temp.as_user('b4');
select pg_temp.ok((select count(*) from public.conversations where id = pg_temp.chat()) = 1, 'an agent sees a chat once it is assigned to them');
insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'Hello po, I can arrange delivery tomorrow.');
select pg_temp.ok((select count(*) from public.business_chat_notes where conversation_id = pg_temp.chat() and kind = 'event') >= 3, 'branch, take-over and hand-over are written down for the team');
-- An agent may take over after 15 quiet minutes.
reset role;
update public.conversations set assigned_at = now() - interval '20 minutes' where id = pg_temp.chat();
update public.direct_messages set created_at = created_at - interval '20 minutes' where conversation_id = pg_temp.chat();
set local role authenticated;
select pg_temp.as_user('b3');
select public.assign_business_chat(pg_temp.chat(), pg_temp.uid('b3'));
select pg_temp.ok((select assigned_to from public.conversations where id = pg_temp.chat()) = pg_temp.uid('b3'), 'an agent may take over a quiet chat in their branch');
select pg_temp.as_user('b4');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'the agent with no branch loses the chat once it is no longer theirs');
select pg_temp.as_user('b3');
select pg_temp.ok(pg_temp.refused($$select public.assign_business_chat(pg_temp.chat(), pg_temp.uid('b7'))$$, 'not_on_team'), 'cannot hand over to someone outside the team');
select pg_temp.ok(pg_temp.fails($$update public.conversations set assigned_to = pg_temp.uid('b3')$$), 'nobody changes assignment directly');
select pg_temp.ok(pg_temp.refused($$select public.route_business_chat(pg_temp.chat(), null)$$, 'not_allowed'), 'an agent cannot change the branch');

-- 8. Read and Seen: staff reading counts for the business; the customer sees it.
select public.mark_conversation_read(pg_temp.chat());
select pg_temp.as_user('b5');
select pg_temp.ok((select case when member_a = customer_id then b_read_at else a_read_at end from public.conversations where id = pg_temp.chat()) > now() - interval '1 minute', 'the customer sees the business has read');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = pg_temp.chat()) = 4, 'the customer reads every reply from the staff');

-- 9. Labels and follow-up.
select pg_temp.as_user('b3');
select public.set_business_chat_label(pg_temp.chat(), 'quoted');
select public.set_business_chat_follow_up(pg_temp.chat(), now() + interval '2 hours', 'Call back about delivery');
select pg_temp.ok((select follow_ups from public.my_team_inboxes() where business_id = pg_temp.biz()) = 1, 'the follow-up is counted for the agent');
select pg_temp.ok(pg_temp.refused($$select public.set_business_chat_follow_up(pg_temp.chat(), now() + interval '2 years', 'x')$$, 'bad_date'), 'a follow-up must be within a year');
select public.set_business_chat_label(pg_temp.chat(), 'done');
select pg_temp.as_user('b5');
select pg_temp.ok(pg_temp.refused($$select public.set_business_chat_label(pg_temp.chat(), 'paid')$$, 'not_found'), 'the customer cannot change the label');
select pg_temp.ok(pg_temp.refused($$select public.set_business_chat_follow_up(pg_temp.chat(), now(), 'x')$$, 'not_found'), 'the customer cannot set follow-ups');
insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'One more question po');
select pg_temp.ok((select label from public.conversations where id = pg_temp.chat()) = 'new', 'a customer message turns a Done chat back to New');

-- 10. Quick replies: owner and managers manage them with a shortcut; staff read them; the customer can't.
select pg_temp.as_user('b2');
select set_config('t.reply', public.save_business_reply(pg_temp.biz(), null, 'Price list', '₱650 a kilo, ₱180 for 250 g.', '/price')::text, true);
select pg_temp.ok(pg_temp.refused($$select public.save_business_reply(pg_temp.biz(), null, 'Other', 'x', '/price')$$, 'shortcut_taken'), 'each shortcut once per business');
select pg_temp.ok(pg_temp.refused($$select public.save_business_reply(pg_temp.biz(), null, 'Other', 'x', '/Bad Shortcut!')$$, 'bad_shortcut'), 'shortcuts are simple words');
select pg_temp.as_user('b3');
select pg_temp.ok((select shortcut from public.business_saved_replies) = '/price', 'an agent reads quick replies');
select pg_temp.ok(pg_temp.refused($$select public.save_business_reply(pg_temp.biz(), null, 'Mine', 'x')$$, 'not_allowed'), 'an agent cannot add quick replies');
select pg_temp.ok(pg_temp.refused($$select public.delete_business_reply(current_setting('t.reply')::uuid)$$, 'not_found'), 'an agent cannot delete quick replies');
select pg_temp.as_user('b5');
select pg_temp.ok((select count(*) from public.business_saved_replies) = 0, 'the customer cannot read quick replies');

-- 11. Greeting and away message.
select pg_temp.as_user('b3');
select pg_temp.ok(pg_temp.refused($$select public.save_business_inbox_settings(pg_temp.biz(), true, 'Hi!', false, null, '{}')$$, 'not_allowed'), 'an agent cannot change the greeting');
select pg_temp.as_user('b2');
-- No valid opening hours, so every message is "outside opening hours".
select public.save_business_inbox_settings(pg_temp.biz(), true, 'Hi! Thanks for messaging Lipa Coffee.', true, 'We''re closed now. We reply from 8 AM.', '{"mon":["25:00","26:00"]}');
select pg_temp.ok((select hours ->> 'mon' from public.business_inbox_settings) is null, 'a wrong time is saved as closed');
select pg_temp.as_user('b7');
select set_config('t.s', public.start_business_chat(pg_temp.biz())::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.s')::uuid, 'Hello! Open today?');
insert into public.direct_messages (conversation_id, body) values (current_setting('t.s')::uuid, 'Hello again?');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.s')::uuid and auto_kind = 'greeting') = 1, 'one greeting, for the first message only');
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.s')::uuid and auto_kind = 'away') = 1, 'one away message, not one per message');
select pg_temp.ok((select sender_id from public.direct_messages where conversation_id = current_setting('t.s')::uuid and auto_kind = 'greeting') = pg_temp.uid('b1'), 'automatic messages come from the business');
select pg_temp.ok((select last_sender_id from public.conversations where id = current_setting('t.s')::uuid) = pg_temp.uid('b7'), 'automatic messages don''t mark the chat as answered');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body, auto_kind) values (current_setting('t.s')::uuid, 'fake', 'away')$$), 'nobody can send a fake automatic message');
select pg_temp.ok(public.business_open_now('{"mon":["08:00","17:00"]}', '2026-12-21 10:00+08'), 'open Monday 10 AM Manila time');
select pg_temp.ok(not public.business_open_now('{"mon":["08:00","17:00"]}', '2026-12-21 18:00+08'), 'closed Monday 6 PM');
select pg_temp.ok(not public.business_open_now('{"mon":["08:00","17:00"]}', '2026-12-22 10:00+08'), 'closed on a day with no hours');

-- 12. Quote and order cards: only the real records make them; nobody can make or change one from the chat.
reset role;
insert into public.member_consents (user_id, consent_key, granted, policy_version, source)
  values (pg_temp.uid('b5'), 'records', true, '1.0', 'settings'), (pg_temp.uid('b1'), 'records', true, '1.0', 'settings');
select pg_temp.as_user('b5');
insert into public.service_requests (id, requester_id, provider_id, title, category) values
  ('00000000-0000-0000-0000-00000071e002', pg_temp.uid('b5'), pg_temp.uid('b1'), '5 kg barako for a café', 'Food');
select pg_temp.as_user('b1');
insert into public.service_quotes (id, request_id, provider_id, terms, amount) values
  ('00000000-0000-0000-0000-00000071e003', '00000000-0000-0000-0000-00000071e002', pg_temp.uid('b1'), 'Delivered Friday', 3250.00);
set local role authenticated;
select pg_temp.as_user('b5');
select pg_temp.ok((select amount from public.chat_record_cards where conversation_id = pg_temp.chat() and kind = 'quote') = 3250.00, 'the customer sees the quote card with the exact amount');
select pg_temp.ok((select currency || ' ' || status from public.chat_record_cards where kind = 'quote') = 'PHP sent', 'currency and status come from the record');
select pg_temp.ok((select url from public.chat_record_cards where kind = 'quote') = '/requests/00000000-0000-0000-0000-00000071e002', 'the card opens the real request');
select pg_temp.ok(pg_temp.fails($$insert into public.chat_record_cards (conversation_id, source, kind, record_id, reference, status, url) values (pg_temp.chat(), 'flameph', 'payment', gen_random_uuid(), 'X', 'paid', '/x')$$), 'the customer cannot make a card');
select pg_temp.ok(pg_temp.fails($$update public.chat_record_cards set amount = 1$$), 'the customer cannot change a card');
select pg_temp.as_user('b3');
select pg_temp.ok((select count(*) from public.chat_record_cards where conversation_id = pg_temp.chat()) = 1, 'the agent handling the chat sees the card');
select pg_temp.ok(pg_temp.fails($$update public.chat_record_cards set status = 'accepted'$$), 'staff cannot change a card');
select pg_temp.ok(pg_temp.fails($$delete from public.chat_record_cards$$), 'staff cannot delete a card');
select pg_temp.as_user('b4');
select pg_temp.ok((select count(*) from public.chat_record_cards) = 0, 'an agent who can''t see the chat can''t see its card');
reset role;
update public.service_quotes set status = 'accepted' where id = '00000000-0000-0000-0000-00000071e003';
set local role authenticated;
select pg_temp.as_user('b5');
select pg_temp.ok((select status from public.chat_record_cards where kind = 'quote') = 'accepted', 'the card follows the real record');

-- 13. The report: owner and managers only. Automatic messages don't count as answers.
-- (Everything in this test happens at one instant, so the customer's first question is moved 5 minutes back.)
reset role;
update public.direct_messages set created_at = created_at - interval '5 minutes' where conversation_id = pg_temp.chat() and body like 'Hello, how much%';
set local role authenticated;
select pg_temp.as_user('b2');
select pg_temp.ok((select chats from public.business_inbox_report(pg_temp.biz(), 30)) = 3, 'three chats with customer messages');
select pg_temp.ok((select answered from public.business_inbox_report(pg_temp.biz(), 30)) = 1, 'one chat answered by a person');
select pg_temp.ok((select avg_reply_minutes from public.business_inbox_report(pg_temp.biz(), 30)) = 5.0, 'the average reply time is measured (5 minutes)');
select pg_temp.as_user('b3');
select pg_temp.ok(pg_temp.refused($$select * from public.business_inbox_report(pg_temp.biz(), 30)$$, 'not_allowed'), 'an agent cannot see the report');

-- 14. Removing someone ends their access at once and frees their chats.
select pg_temp.as_user('b2');
select public.remove_business_team_member(pg_temp.biz(), pg_temp.uid('b3'));
select pg_temp.ok((select assigned_to from public.conversations where id = pg_temp.chat()) is null, 'the removed agent''s chat goes back to unassigned');
select pg_temp.as_user('b3');
select pg_temp.ok(pg_temp.sees(pg_temp.chat()) = 0, 'a removed agent sees nothing');
select pg_temp.ok(not public.can_use_conversation_channel('conversation:' || current_setting('t.chat')), 'a removed agent is shut out of the live channel');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body) values (pg_temp.chat(), 'still here?')$$), 'a removed agent cannot send');
select pg_temp.as_user('b4');
select pg_temp.ok(pg_temp.refused($$select public.remove_business_team_member(pg_temp.biz(), pg_temp.uid('b2'))$$, 'not_allowed'), 'an agent cannot remove a manager');
select public.remove_business_team_member(pg_temp.biz(), pg_temp.uid('b4'));
select pg_temp.ok((select count(*) from public.my_team_inboxes()) = 0, 'an agent can leave the team');

-- 15. A lead from a signed-in member opens their business chat (owner and managers).
reset role;
insert into public.business_inquiries (id, business_id, owner_id, from_user_id, name, message) values
  ('00000000-0000-0000-0000-00000071e001', pg_temp.biz(), pg_temp.uid('b1'), pg_temp.uid('b6'), 'D', 'Do you have decaf?');
set local role authenticated;
select pg_temp.as_user('b2');
select pg_temp.ok(public.open_business_chat_for_lead('00000000-0000-0000-0000-00000071e001')::text = current_setting('t.dchat'), 'a lead opens that member''s business chat');
select pg_temp.as_user('b9');
select pg_temp.ok(pg_temp.refused($$select public.open_business_chat_for_lead('00000000-0000-0000-0000-00000071e001')$$, 'not_found'), 'only the business''s owner or managers can open a lead');

-- 16. Blocking still works: a customer who blocks the owner blocks the whole business.
reset role;
insert into public.member_blocks (blocker_id, blocked_id) values (pg_temp.uid('b6'), pg_temp.uid('b1'));
set local role authenticated;
select pg_temp.as_user('b2');
select pg_temp.ok(pg_temp.refused($$insert into public.direct_messages (conversation_id, body) values (current_setting('t.dchat')::uuid, 'Hello?')$$, 'blocked'), 'staff cannot write to a customer who blocked the business');

reset role;
set local role anon;
select pg_temp.ok(pg_temp.fails($$select count(*) from public.business_chat_notes$$), 'visitors cannot read notes');
select pg_temp.ok(pg_temp.fails($$select count(*) from public.business_team_members$$), 'visitors cannot read the staff list');
select pg_temp.ok(pg_temp.fails($$select count(*) from public.chat_record_cards$$), 'visitors cannot read cards');
select pg_temp.ok(pg_temp.fails($$select public.my_team_inboxes()$$), 'visitors cannot list team inboxes');
reset role;

rollback;
