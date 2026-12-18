\set ON_ERROR_STOP 1
-- Community Reach Phase 6 (0056) database tests: chapter leaders, approvals and covers. Run on a LOCAL copy built from
-- migrations 0001-0056, never on the live database. Every line that expects a refusal stops the run if it doesn't come.
-- People: M member (no role), L1 leader of chapter A, L2 leader of chapter B, A admin.

insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000056a1', 'm56@x.test', now()), ('00000000-0000-0000-0000-0000000056c1', 'l1@x.test', now()),
 ('00000000-0000-0000-0000-0000000056c2', 'l2@x.test', now()), ('00000000-0000-0000-0000-0000000056d1', 'a56@x.test', now())
on conflict (id) do nothing;
update public.profiles set full_name = 'Person ' || right(id::text, 2) where id::text like '00000000-0000-0000-0000-000000005%';
insert into public.chapters (id, name, slug, province, published, status) values
 ('56000000-0000-0000-0000-00000000000a', 'Chapter A', 'chapter-a-56', 'Cavite', true, 'forming'),
 ('56000000-0000-0000-0000-00000000000b', 'Chapter B', 'chapter-b-56', 'Laguna', true, 'forming') on conflict (id) do nothing;
insert into public.roles (user_id, role, chapter_id) values
 ('00000000-0000-0000-0000-0000000056c1', 'chapter_leader', '56000000-0000-0000-0000-00000000000a'),
 ('00000000-0000-0000-0000-0000000056c2', 'chapter_leader', '56000000-0000-0000-0000-00000000000b');
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000056d1', 'admin');

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when who in ('anon', 'service') then '' else who end, false);
  execute case who when 'anon' then 'set role anon' when 'service' then 'set role service_role' else 'set role authenticated' end;
end $$;
create or replace function pg_temp.refused(stmt text, expected text, what text) returns void language plpgsql as $$
begin
  begin execute stmt; exception
    when insufficient_privilege then if expected = '!privilege' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when others then if sqlerrm = expected then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: % (wanted %)', what, sqlerrm, expected;
  end;
  raise exception 'NOT REFUSED: %', what;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role, anon;
-- A1: chapter A, active and shown with an approved count. B1: chapter B. N: no chapter.
insert into public.social_communities (name, platform, kind, url, metric, status, public_ok, chapter_id) values
 ('A one', 'facebook', 'group', 'https://www.facebook.com/groups/test56a1', 'members', 'active', true, '56000000-0000-0000-0000-00000000000a'),
 ('B one', 'facebook', 'group', 'https://www.facebook.com/groups/test56b1', 'members', 'active', true, '56000000-0000-0000-0000-00000000000b'),
 ('No chapter', 'facebook', 'group', 'https://www.facebook.com/groups/test56n1', 'members', 'active', true, null);
insert into t select 'A1', id::text from public.social_communities where url like '%test56a1';
insert into t select 'B1', id::text from public.social_communities where url like '%test56b1';
insert into t select 'N1', id::text from public.social_communities where url like '%test56n1';
insert into public.social_community_counts (community_id, metric, count, observed_at) select v::uuid, 'members', 1000, now() - interval '1 day' from t where k = 'A1';
insert into t select 'total0', public.community_reach_summary()->>'reach_total';

\echo '--- 1. visitors: no access at all'
select pg_temp.act('anon');
select pg_temp.refused($$select * from public.community_area_list()$$, '!privilege', 'visitor area list');
select pg_temp.refused($$select public.community_area_record_counts('[]')$$, '!privilege', 'visitor counts');
select pg_temp.refused($$select public.community_area_save(null, '{}')$$, '!privilege', 'visitor adds');
select pg_temp.refused($$select * from public.community_pending_counts()$$, '!privilege', 'visitor waiting list');
select pg_temp.refused($$select public.community_review_counts(array[1::bigint], 'approved')$$, '!privilege', 'visitor approves');
select pg_temp.refused($$select * from public.social_community_counts$$, '!privilege', 'visitor reads counts table');

\echo '--- 2. members without a chapter role'
select pg_temp.act('00000000-0000-0000-0000-0000000056a1');
select pg_temp.refused($$select * from public.community_area_list()$$, 'not_allowed', 'member area list');
select pg_temp.refused(format($$select public.community_area_record_counts('[{"id":"%s","count":5}]')$$, (select v from t where k='A1')), 'not_allowed', 'member counts');
select pg_temp.refused($$select public.community_area_save(null, '{"chapter_id":"56000000-0000-0000-0000-00000000000a","name":"X","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56x"}')$$, 'not_allowed', 'member adds');
select pg_temp.refused(format($$select * from public.community_history('%s')$$, (select v from t where k='A1')), 'not_allowed', 'member history');

\echo '--- 3. chapter leader: own area only'
select pg_temp.act('00000000-0000-0000-0000-0000000056c1');
select pg_temp.ok((select count(*) = 1 and bool_and(chapter_name = 'Chapter A') from public.community_area_list()), 'leader A sees only chapter A');
select pg_temp.ok((select count = 1000 and pending_count is null from public.community_area_list() where id = (select v from t where k='A1')::uuid), 'approved count shown, nothing waiting');
select pg_temp.ok(public.community_area_record_counts(format('[{"id":"%s","count":"1500","note":"checked"}]', (select v from t where k='A1'))::jsonb) = 1, 'leader saves a count');
select pg_temp.ok((select pending_count = 1500 and count = 1000 from public.community_area_list() where id = (select v from t where k='A1')::uuid), 'it waits; total count unchanged');
select pg_temp.refused(format($$select public.community_area_record_counts('[{"id":"%s","count":5}]')$$, (select v from t where k='B1')), 'not_allowed', 'leader A counts chapter B');
select pg_temp.refused(format($$select public.community_area_record_counts('[{"id":"%s","count":5}]')$$, (select v from t where k='N1')), 'not_allowed', 'leader counts a community with no chapter');
select pg_temp.refused(format($$select public.community_area_record_counts('[{"id":"%s","count":5},{"id":"%s","count":6}]')$$, (select v from t where k='A1'), (select v from t where k='B1')), 'not_allowed', 'mixed list: all or nothing');
select pg_temp.refused(format($$select public.community_area_record_counts('[{"id":"%s","count":"-3"}]')$$, (select v from t where k='A1')), 'bad_count', 'negative count');
select pg_temp.refused($$select public.community_area_record_counts('[{"id":"not-a-uuid","count":3}]')$$, 'not_found', 'bad id');
-- add a draft
insert into t select 'D1', public.community_area_save(null, '{"chapter_id":"56000000-0000-0000-0000-00000000000a","name":"Cavite sellers","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56d1","public_ok":true,"status":"active","featured":true}')::text;
select pg_temp.refused($$select public.community_area_save(null, '{"chapter_id":"56000000-0000-0000-0000-00000000000b","name":"Laguna","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56d2"}')$$, 'not_allowed', 'leader A adds to chapter B');
select pg_temp.refused($$select public.community_area_save(null, '{"name":"No area","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56d3"}')$$, 'bad_chapter', 'leader adds without a chapter');
select pg_temp.refused($$select public.community_area_save(null, '{"chapter_id":"56000000-0000-0000-0000-00000000000a","name":"Dup","platform":"facebook","kind":"group","metric":"members","url":"https://m.facebook.com/groups/test56a1/"}')$$, 'duplicate_url', 'same address twice');
select pg_temp.refused($$select public.community_area_save(null, '{"chapter_id":"56000000-0000-0000-0000-00000000000a","name":"Bad","platform":"facebook","kind":"group","metric":"members","url":"https://evil.example/groups/x"}')$$, 'bad_url', 'not a Facebook address');
select pg_temp.ok(public.community_area_save((select v from t where k='D1')::uuid, '{"chapter_id":"56000000-0000-0000-0000-00000000000a","name":"Cavite sellers PH","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56d1"}') is not null, 'leader edits own draft');
select pg_temp.refused(format($$select public.community_area_save('%s', '{"chapter_id":"56000000-0000-0000-0000-00000000000a","name":"Renamed","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56a1"}')$$, (select v from t where k='A1')), 'not_draft', 'leader edits an active community');
select pg_temp.ok(exists (select 1 from public.community_history((select v from t where k='A1')::uuid) where review_status = 'pending' and count = 1500), 'leader sees own history with the waiting mark');
select pg_temp.refused(format($$select * from public.community_history('%s')$$, (select v from t where k='B1')), 'not_allowed', 'leader A reads chapter B history');
-- admin-only things stay admin-only
select pg_temp.refused($$select * from public.community_admin_list()$$, 'not_allowed', 'leader admin list');
select pg_temp.refused($$select * from public.community_pending_counts()$$, 'not_allowed', 'leader waiting list');
select pg_temp.refused($$select public.community_review_counts(array[1::bigint], 'approved')$$, 'not_allowed', 'leader approves');
select pg_temp.refused(format($$select public.community_set_status('%s', 'active')$$, (select v from t where k='D1')), 'not_allowed', 'leader makes active');
select pg_temp.refused(format($$select public.community_record_counts('[{"id":"%s","count":5}]')$$, (select v from t where k='A1')), 'not_allowed', 'leader uses the admin count function');
select pg_temp.refused($$select * from public.social_communities$$, '!privilege', 'leader reads the table directly');
reset role;
select pg_temp.ok((select status = 'draft' and not public_ok and not featured and chapter_id = '56000000-0000-0000-0000-00000000000a' and name = 'Cavite sellers PH'
  from public.social_communities where id = (select v from t where k='D1')::uuid), 'leader draft is hidden, not featured, in chapter A (display fields ignored)');
select pg_temp.ok((public.community_reach_summary()->>'reach_total') = (select v from t where k='total0'), 'total unchanged while the count waits');

\echo '--- 4. admin: waiting list, approve and reject'
select pg_temp.act('00000000-0000-0000-0000-0000000056d1');
insert into t select 'P1', id::text from public.community_pending_counts() where count = 1500;
select pg_temp.ok((select current_count = 1000 and chapter_name = 'Chapter A' and entered_by_name = 'Person c1' from public.community_pending_counts() where id = (select v from t where k='P1')::bigint), 'waiting list shows old and new count, chapter and who');
select pg_temp.ok((select pending_counts = 1 and count = 1000 from public.community_admin_list() where id = (select v from t where k='A1')::uuid), 'admin list: 1 waiting, count still 1000');
select pg_temp.ok(public.community_review_counts(array[(select v from t where k='P1')::bigint], 'approved') = 1, 'admin approves');
select pg_temp.refused(format($$select public.community_review_counts(array[%s::bigint], 'rejected')$$, (select v from t where k='P1')), 'already_decided', 'decide twice');
select pg_temp.refused($$select public.community_review_counts(array[1::bigint], 'maybe')$$, 'bad_input', 'unknown decision');
select pg_temp.ok((select count = 1500 and previous_count = 1000 and pending_counts = 0 from public.community_admin_list() where id = (select v from t where k='A1')::uuid), 'approved count is now the latest');
reset role;
select pg_temp.ok((public.community_reach_summary()->>'reach_total')::bigint = (select v from t where k='total0')::bigint + 500, 'total went up by 500 after approval');
select pg_temp.act('00000000-0000-0000-0000-0000000056c1');
select public.community_area_record_counts(format('[{"id":"%s","count":99999}]', (select v from t where k='A1'))::jsonb);
select pg_temp.act('00000000-0000-0000-0000-0000000056d1');
select pg_temp.ok(public.community_review_counts(array(select id from public.community_pending_counts() where count = 99999), 'rejected', 'typo') = 1, 'admin rejects a wrong count');
select pg_temp.ok((select count = 1500 from public.community_admin_list() where id = (select v from t where k='A1')::uuid), 'rejected count is ignored');
select pg_temp.ok(exists (select 1 from public.community_history((select v from t where k='A1')::uuid) where count = 99999 and review_status = 'rejected' and review_note = 'typo' and change is null), 'history keeps the rejected count with the reason');
select pg_temp.ok((select last_rejected_at is not null from public.community_area_list() where id = (select v from t where k='A1')::uuid), 'leader list shows it was rejected');
select pg_temp.ok(public.community_area_record_counts(format('[{"id":"%s","count":1600}]', (select v from t where k='A1'))::jsonb) = 1, 'admin counts from the area page');
select pg_temp.ok((select count = 1600 from public.community_admin_list() where id = (select v from t where k='A1')::uuid), 'admin count is approved at once');

\echo '--- 5. admin: chapter and cover'
select pg_temp.ok(public.community_save((select v from t where k='N1')::uuid, '{"name":"No chapter","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56n1","public_ok":true,"chapter_id":"56000000-0000-0000-0000-00000000000b","cover_path":"communities/covers/x.jpg"}') is not null, 'admin sets chapter and cover');
select pg_temp.ok((select chapter_name = 'Chapter B' and cover_path = 'communities/covers/x.jpg' from public.community_admin_list() where id = (select v from t where k='N1')::uuid), 'admin list shows them');
select pg_temp.ok(public.community_save((select v from t where k='N1')::uuid, '{"name":"No chapter","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56n1","public_ok":true}') is not null, 'save without those keys');
reset role;
select pg_temp.ok((select chapter_id is not null and cover_path is not null from public.social_communities where id = (select v from t where k='N1')::uuid), 'missing keys keep chapter and cover');
select pg_temp.act('00000000-0000-0000-0000-0000000056d1');
select pg_temp.refused(format($$select public.community_save('%s', '{"name":"No chapter","platform":"facebook","kind":"group","metric":"members","url":"https://www.facebook.com/groups/test56n1","chapter_id":"56000000-0000-0000-0000-0000000000ff"}')$$, (select v from t where k='N1')), 'bad_chapter', 'unknown chapter');
reset role;
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.community_reach_summary()->'communities') e where e->>'cover_path' = 'communities/covers/x.jpg'), 'public list carries the cover');
select pg_temp.act('00000000-0000-0000-0000-0000000056c2');
select pg_temp.ok((select count(*) = 2 from public.community_area_list()), 'leader B now sees B one + the moved community');

\echo '--- 6. counts stay append-only (even for the database owner)'
reset role;
select pg_temp.refused(format($$update public.social_community_counts set count = 1 where community_id = '%s' and review_status = 'approved'$$, (select v from t where k='A1')), 'append_only', 'edit an approved count');
select pg_temp.refused(format($$delete from public.social_community_counts where community_id = '%s'$$, (select v from t where k='A1')), 'append_only', 'delete counts');
select pg_temp.refused(format($$update public.social_community_counts set review_status = 'pending' where community_id = '%s' and review_status = 'rejected'$$, (select v from t where k='A1')), 'append_only', 'un-decide a count');
select pg_temp.act('00000000-0000-0000-0000-0000000056c1');
select public.community_area_record_counts(format('[{"id":"%s","count":1700}]', (select v from t where k='A1'))::jsonb);
reset role;
select pg_temp.refused($$update public.social_community_counts set review_status = 'approved', count = 9 where review_status = 'pending' and count = 1700$$, 'append_only', 'approve and change the number at once');
select pg_temp.ok((select count(*) = 1 from public.social_community_counts where review_status = 'pending' and count = 1700), 'the waiting count is untouched');

\echo 'ALL 0056 TESTS PASSED'
