\set ON_ERROR_STOP 1
-- 0067 database tests: one inbox (chats on the other sites). Run on a LOCAL copy built from migrations 0001-0067,
-- never on the live database. Everything runs in one transaction and is rolled back.
-- People: A has chats on MarketplacePH and NegosyoDepot and one FLAME PH message from B. C is someone else.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at) values
 ('00000000-0000-0000-0000-0000000067a1', 'a67@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000067a2', 'b67@x.test', now(), '{}', now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000067a3', 'c67@x.test', now(), '{}', now() - interval '30 days');
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), created_at = now() - interval '30 days'
 where id::text like '00000000-0000-0000-0000-0000000067a%';

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

-- The server (service role) writes rows.
insert into public.linked_threads (user_id, source, ref, kind, title, other_name, path, unread, last_at, is_business) values
 ('00000000-0000-0000-0000-0000000067a1', 'marketplaceph', 'mph:shop:0001abcd', 'shop', 'Mango jam 250g', 'Tindahan ni Ana',
  '/messages/11111111-1111-4111-8111-111111111111', 2, now() - interval '1 hour', false),
 ('00000000-0000-0000-0000-0000000067a1', 'negosyodepot', 'nd:lead:0002abcd', 'franchise_lead', 'Kape franchise', 'Juan',
  '/#/inbox/franchise_lead/22222222-2222-4222-8222-222222222222', 1, now() - interval '2 hours', true),
 ('00000000-0000-0000-0000-0000000067a3', 'managerspizza', 'mp:order:0003abcd', 'order', 'Order 1001', 'Manager''s Pizza Lipa',
  '/messages/33333333-3333-4333-8333-333333333333', 4, now(), false);

-- Checks on what may be saved.
select pg_temp.ok(pg_temp.fails($$insert into public.linked_threads (user_id, source, ref, kind, title, path, last_at) values ('00000000-0000-0000-0000-0000000067a1', 'evil', 'evil:00001', 'shop', 'x', '/messages/x', now())$$), 'unknown site refused');
select pg_temp.ok(pg_temp.fails($$insert into public.linked_threads (user_id, source, ref, kind, title, path, last_at) values ('00000000-0000-0000-0000-0000000067a1', 'marketplaceph', 'mph:00002', 'shop', 'x', '//evil.example', now())$$), 'path to another host refused');
select pg_temp.ok(pg_temp.fails($$insert into public.linked_threads (user_id, source, ref, kind, title, path, last_at) values ('00000000-0000-0000-0000-0000000067a1', 'marketplaceph', 'mph:shop:0001abcd', 'shop', 'x', '/messages/1', now())$$), 'one row per member, site and chat');
select pg_temp.ok(pg_temp.fails($$insert into public.linked_threads (user_id, source, ref, kind, title, path, last_at, unread) values ('00000000-0000-0000-0000-0000000067a1', 'marketplaceph', 'mph:00003x', 'shop', 'x', '/messages/1', now(), -1)$$), 'negative unread refused');

-- A FLAME PH message from B to A.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000067a2', true);
select set_config('t.conv', public.start_conversation('00000000-0000-0000-0000-0000000067a1')::text, true);
insert into public.direct_messages (conversation_id, body) values (current_setting('t.conv')::uuid, 'Hello A');

-- A reads only A's rows.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000067a1', true);
select pg_temp.ok((select count(*) from public.linked_threads) = 2, 'A sees only their own 2 chats');
select pg_temp.ok(public.unread_linked_threads() = 3, 'A has 3 unread on other sites');
select pg_temp.ok(pg_temp.fails($$insert into public.linked_threads (user_id, source, ref, kind, title, path, last_at) values ('00000000-0000-0000-0000-0000000067a1', 'marketplaceph', 'mph:00009x', 'shop', 'x', '/messages/1', now())$$), 'members cannot add rows');
select pg_temp.ok(pg_temp.fails($$update public.linked_threads set unread = 0$$), 'members cannot change unread counts');
select pg_temp.ok(pg_temp.fails($$select public.unread_chats_for('00000000-0000-0000-0000-0000000067a3')$$), 'members cannot ask for someone else''s total');

-- Hide: own rows only, and hidden rows don't count.
update public.linked_threads set hidden_at = now() where ref = 'nd:lead:0002abcd';
select pg_temp.ok(public.unread_linked_threads() = 2, 'hidden chat no longer counts');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000067a3', true);
select pg_temp.ok((select count(*) from public.linked_threads) = 1, 'C sees only their own chat');
update public.linked_threads set hidden_at = now() where user_id = '00000000-0000-0000-0000-0000000067a1';
reset role;
select pg_temp.ok((select count(*) from public.linked_threads where user_id = '00000000-0000-0000-0000-0000000067a1' and hidden_at is not null) = 1, 'C could not hide A''s chats');

-- Server total: FLAME PH unread + other sites.
select pg_temp.ok(public.unread_chats_for('00000000-0000-0000-0000-0000000067a1') = 3, 'A total = 1 FLAME PH + 2 visible on other sites');

-- Signed-out visitors get nothing.
set local role anon;
select pg_temp.ok(pg_temp.fails($$select count(*) from public.linked_threads$$), 'anon cannot read chats');
select pg_temp.ok(pg_temp.fails($$select public.unread_linked_threads()$$), 'anon cannot call the unread count');
reset role;

select pg_temp.ok((select pg_get_constraintdef(oid) like '%chat_thread%' from pg_constraint where conname = 'ecosystem_access_log_purpose_check'), 'log accepts chat_thread');
select pg_temp.ok(not has_function_privilege('anon', 'public.can_use_conversation_channel(text)', 'execute'), 'typing check closed to anon');

rollback;
