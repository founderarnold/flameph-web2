\set ON_ERROR_STOP 1
-- 0068 database tests: photos, files and voice notes, reply, react, edit, remove, pin/mute/archive, Requests, search.
-- Run on a LOCAL copy built from migrations 0001-0068, never on the live database. One transaction, rolled back.
-- People: A and B chat (an old chat, from before 0068). C is a stranger who writes to A. D is not in any chat.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at) values
 ('00000000-0000-0000-0000-0000000068a1', 'a68@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000068a2', 'b68@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000068a3', 'c68@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000068a4', 'd68@x.test', now(), '{}', now() - interval '30 days');
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000068a%';

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create or replace function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000068' || u, true); $$;

set local role authenticated;
select pg_temp.as_user('a1');
select set_config('t.ab', public.start_conversation('00000000-0000-0000-0000-0000000068a2')::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.ab')::uuid, 'Mango jam 250g is ₱180 per jar');
select pg_temp.as_user('a2');
insert into public.direct_messages (conversation_id, body) values (current_setting('t.ab')::uuid, 'Thanks! Can you deliver to Lipa?');
reset role;

-- Text-only messages work as before; new columns are empty.
select pg_temp.ok((select count(*) from public.direct_messages where conversation_id = current_setting('t.ab')::uuid and attachment_path is null and reply_to is null) = 2, 'old-style messages unchanged');

-- Reply to a message in the same chat.
set local role authenticated;
select pg_temp.as_user('a1');
select set_config('t.m1', (select id::text from public.direct_messages where body like 'Mango%'), true);
insert into public.direct_messages (conversation_id, body, reply_to) values (current_setting('t.ab')::uuid, 'Yes, ₱50 delivery', current_setting('t.m1')::uuid);
select pg_temp.ok((select reply_to::text from public.direct_messages where body = 'Yes, ₱50 delivery') = current_setting('t.m1'), 'reply saved');

-- C (stranger) starts a chat with A: it is a request for A until A answers.
select pg_temp.as_user('a3');
select set_config('t.ca', public.start_conversation('00000000-0000-0000-0000-0000000068a1')::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.ca')::uuid, 'Hi, wholesale price?');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body, reply_to) values (current_setting('t.ca')::uuid, 'x', current_setting('t.m1')::uuid)$$), 'reply to a message in another chat refused');
select pg_temp.as_user('a1');
select pg_temp.ok((select accepted_at is null from public.conversation_settings where conversation_id = current_setting('t.ca')::uuid and user_id = auth.uid()) is not false, 'new chat from a stranger is not accepted yet');
select public.set_conversation_setting(current_setting('t.ca')::uuid, 'accept');
select pg_temp.ok((select accepted_at is not null from public.conversation_settings where conversation_id = current_setting('t.ca')::uuid and user_id = auth.uid()), 'A accepted the request');

-- Pin, mute, archive: own rows only.
select public.set_conversation_setting(current_setting('t.ab')::uuid, 'pin');
select public.set_conversation_setting(current_setting('t.ab')::uuid, 'mute');
select public.set_conversation_setting(current_setting('t.ca')::uuid, 'archive');
select pg_temp.ok((select pinned_at is not null and muted from public.conversation_settings where conversation_id = current_setting('t.ab')::uuid and user_id = auth.uid()), 'pinned and muted');
select pg_temp.ok(pg_temp.fails($$select public.set_conversation_setting(current_setting('t.ab')::uuid, 'drop table')$$), 'unknown switch refused');
select pg_temp.ok(pg_temp.fails($$update public.conversation_settings set muted = true$$), 'settings change only through the function');
select pg_temp.as_user('a4');
select pg_temp.ok(pg_temp.fails($$select public.set_conversation_setting(current_setting('t.ab')::uuid, 'pin')$$), 'D cannot pin a chat they are not in');
select pg_temp.ok((select count(*) from public.conversation_settings) = 0, 'D sees no one''s settings');
-- A new message takes the chat out of the archive.
select pg_temp.as_user('a3');
insert into public.direct_messages (conversation_id, body) values (current_setting('t.ca')::uuid, 'Following up');
select pg_temp.as_user('a1');
select pg_temp.ok((select archived_at is null from public.conversation_settings where conversation_id = current_setting('t.ca')::uuid and user_id = auth.uid()), 'new message un-archives');

-- Reactions.
select public.react_message(current_setting('t.m1')::uuid, '👍');
select public.react_message(current_setting('t.m1')::uuid, '❤️');
select pg_temp.ok((select count(*) from public.message_reactions where message_id = current_setting('t.m1')::uuid) = 1, 'one reaction per member (changed, not added)');
select pg_temp.ok(pg_temp.fails($$select public.react_message(current_setting('t.m1')::uuid, '💩')$$), 'emoji outside the list refused');
select pg_temp.ok(pg_temp.fails($$insert into public.message_reactions (message_id, user_id, conversation_id, emoji) values (current_setting('t.m1')::uuid, auth.uid(), current_setting('t.ab')::uuid, '👍')$$), 'reactions only through the function');
select pg_temp.as_user('a4');
select pg_temp.ok(pg_temp.fails($$select public.react_message(current_setting('t.m1')::uuid, '👍')$$), 'D cannot react in a chat they are not in');
select pg_temp.ok((select count(*) from public.message_reactions) = 0, 'D sees no reactions');

-- Edit within 15 minutes; not someone else's.
select pg_temp.as_user('a2');
select pg_temp.ok(pg_temp.fails($$select public.edit_message(current_setting('t.m1')::uuid, 'hacked')$$), 'B cannot edit A''s message');
select pg_temp.as_user('a1');
select public.edit_message(current_setting('t.m1')::uuid, 'Mango jam 250g is ₱175 per jar');
select pg_temp.ok((select body = 'Mango jam 250g is ₱175 per jar' and edited_at is not null from public.direct_messages where id = current_setting('t.m1')::uuid), 'edited');
reset role;
update public.direct_messages set created_at = now() - interval '20 minutes' where body = 'Yes, ₱50 delivery';
set local role authenticated;
select pg_temp.as_user('a1');
select pg_temp.ok(pg_temp.fails($$select public.edit_message((select id from public.direct_messages where body = 'Yes, ₱50 delivery'), 'Yes, free delivery')$$), 'no edit after 15 minutes');

-- Search: own chats only, by word or price; removed messages are not found.
select pg_temp.ok((select count(*) from public.search_my_messages('₱175')) = 1, 'A finds the price');
select pg_temp.ok((select count(*) from public.search_my_messages('lipa')) = 1, 'search ignores capitals');
select pg_temp.ok((select count(*) from public.search_my_messages('%')) = 0, 'a % sign is searched as itself');
select pg_temp.ok((select count(*) from public.search_my_messages('a')) = 0, 'one letter is too short');
select pg_temp.as_user('a4');
select pg_temp.ok((select count(*) from public.search_my_messages('Mango')) = 0, 'D finds nothing in other people''s chats');

-- Files: upload into your own folder of your own chat; the message must point at a stored file.
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('chat-media', current_setting('t.ab') || '/00000000-0000-0000-0000-0000000068a1/11111111-1111-4111-8111-111111111111.jpg', '00000000-0000-0000-0000-0000000068a1', '{"size": 123456}'),
 ('chat-media', current_setting('t.ab') || '/00000000-0000-0000-0000-0000000068a2/22222222-2222-4222-8222-222222222222.webm', '00000000-0000-0000-0000-0000000068a2', '{"size": 45678}');
set local role authenticated;
select pg_temp.as_user('a1');
select set_config('t.photo', current_setting('t.ab') || '/00000000-0000-0000-0000-0000000068a1/11111111-1111-4111-8111-111111111111.jpg', true);
insert into public.direct_messages (conversation_id, body, attachment_path, attachment_kind, attachment_size)
  values (current_setting('t.ab')::uuid, '📷 Photo', current_setting('t.photo'), 'image', 1);
select pg_temp.ok((select attachment_size from public.direct_messages where attachment_path = current_setting('t.photo')) = 123456, 'size taken from storage, not from the phone');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body, attachment_path, attachment_kind) values (current_setting('t.ab')::uuid, 'again', current_setting('t.photo'), 'image')$$), 'one file, one message');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body, attachment_path, attachment_kind) values (current_setting('t.ab')::uuid, 'x', current_setting('t.ab') || '/00000000-0000-0000-0000-0000000068a2/22222222-2222-4222-8222-222222222222.webm', 'voice')$$), 'cannot send someone else''s upload');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body, attachment_path, attachment_kind) values (current_setting('t.ab')::uuid, 'x', current_setting('t.ab') || '/00000000-0000-0000-0000-0000000068a1/33333333-3333-4333-8333-333333333333.jpg', 'image')$$), 'cannot point at a file that is not stored');
select pg_temp.ok(pg_temp.fails($$insert into public.direct_messages (conversation_id, body, attachment_path, attachment_kind) values (current_setting('t.ab')::uuid, 'x', '../../etc/passwd', 'image')$$), 'odd paths refused');
-- Who can see the file.
select pg_temp.as_user('a2');
select pg_temp.ok((select count(*) from storage.objects where name = current_setting('t.photo')) = 1, 'B can open the photo in their chat');
select pg_temp.ok((select count(*) from storage.objects where bucket_id = 'chat-media' and name like '%.webm') = 1, 'B sees their own unsent voice note');
select pg_temp.as_user('a3');
select pg_temp.ok((select count(*) from storage.objects where bucket_id = 'chat-media') = 0, 'C sees no files from a chat they are not in');
select pg_temp.ok(pg_temp.fails($$insert into storage.objects (bucket_id, name, owner_id) values ('chat-media', current_setting('t.ab') || '/00000000-0000-0000-0000-0000000068a3/44444444-4444-4444-8444-444444444444.jpg', auth.uid()::text)$$), 'C cannot upload into A and B''s chat');

-- Remove: the text and file go away for both; not while a report is open.
select pg_temp.as_user('a1');
select public.remove_message((select id from public.direct_messages where attachment_path = current_setting('t.photo')));
select pg_temp.ok((select body = 'Message removed' and removed_at is not null from public.direct_messages where attachment_path = current_setting('t.photo')), 'removed');
select pg_temp.as_user('a2');
select pg_temp.ok((select count(*) from storage.objects where name = current_setting('t.photo')) = 0, 'removed photo can no longer be opened');
select pg_temp.ok((select count(*) from public.search_my_messages('Photo')) = 0, 'removed message not found by search');
select pg_temp.ok(pg_temp.fails($$select public.remove_message(current_setting('t.m1')::uuid)$$), 'B cannot remove A''s message');
reset role;
insert into public.moderation_reports (reporter_id, target_type, target_id, reason)
  values ('00000000-0000-0000-0000-0000000068a2', 'message', current_setting('t.m1')::uuid, 'scam');
set local role authenticated;
select pg_temp.as_user('a1');
select pg_temp.ok(pg_temp.fails($$select public.remove_message(current_setting('t.m1')::uuid)$$), 'cannot remove a message while it is reported');
reset role;

-- Signed-out visitors get nothing.
set local role anon;
select pg_temp.ok(pg_temp.fails($$select * from public.search_my_messages('Mango')$$), 'visitors cannot search');
select pg_temp.ok(pg_temp.fails($$select * from public.message_reactions$$), 'visitors cannot read reactions');
reset role;

select 'ALL 0068 CHECKS PASSED' as result;
rollback;
