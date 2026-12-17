\set ON_ERROR_STOP 1
-- Community Reach Phase 1 (0054) database tests. Run on a LOCAL copy built from migrations 0001-0054, never on the
-- live database. Every line that expects a refusal stops the run if the refusal does not come.
-- People: m01-m04 confirmed members, U email not confirmed, L chapter leader, A admin, S super admin (founder).

insert into auth.users (id, email, email_confirmed_at)
select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@x.test', now() from generate_series(1, 4) n;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000b1', 'u@x.test', null), ('00000000-0000-0000-0000-0000000000c1', 'l@x.test', now()),
 ('00000000-0000-0000-0000-0000000000d1', 'a@x.test', now()), ('00000000-0000-0000-0000-0000000000e1', 's@x.test', now());
update public.profiles set full_name = 'Person ' || right(id::text, 2);
insert into public.chapters (id, name, slug, province, published, status) values ('11111111-0000-0000-0000-000000000001', 'Cavite', 'cavite', 'Cavite', true, 'forming');
insert into public.roles (user_id, role, chapter_id) values ('00000000-0000-0000-0000-0000000000c1', 'chapter_leader', '11111111-0000-0000-0000-000000000001');
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin'), ('00000000-0000-0000-0000-0000000000e1', 'super_admin');

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when who in ('anon', 'service') then '' else who end, false);
  execute case who when 'anon' then 'set role anon' when 'service' then 'set role service_role' else 'set role authenticated' end;
end $$;
create or replace function pg_temp.refused(stmt text, expected text, what text) returns void language plpgsql as $$
begin
  begin execute stmt; exception
    when insufficient_privilege then if expected = '!privilege' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when check_violation then if expected = '!check' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when foreign_key_violation then if expected = '!fk' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when unique_violation then if expected = '!unique' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when others then if sqlerrm = expected then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: % (wanted %)', what, sqlerrm, expected;
  end;
  raise exception 'NOT REFUSED: %', what;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.s() returns jsonb language sql as $$ select public.community_reach_summary() $$;
grant execute on function pg_temp.s() to service_role;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role;
insert into t select 'any', id from public.social_communities limit 1;

\echo '--- 1. starting list: 33 hidden drafts, nothing public, total = registered members'
select pg_temp.ok((select count(*) from public.social_communities) = 33, '33 starting links');
select pg_temp.ok((select count(*) from public.social_communities where status = 'draft' and not public_ok) = 33, 'all drafts, none public');
select pg_temp.ok((select count(*) from public.social_communities where kind = 'page' and metric = 'followers') = 5, '5 Facebook Pages use followers');
select pg_temp.ok((public.public_stats()->>'members')::int = 7, 'public_stats members = 7 confirmed');
select pg_temp.ok((public.community_reach_summary()->>'reach_total')::int = 7, 'total = registered members while nothing is counted');
select pg_temp.ok(jsonb_array_length(public.community_reach_summary()->'communities') = 0, 'no public community yet');

\echo '--- 2. who may use it'
select pg_temp.act('anon');
select pg_temp.refused($$select public.community_reach_summary()$$, '!privilege', 'visitors cannot run the total directly');
select pg_temp.refused($$select * from public.social_communities$$, '!privilege', 'visitors cannot read the table');
select pg_temp.refused($$select * from public.community_admin_list()$$, '!privilege', 'visitors cannot list');
reset role;
select pg_temp.act('00000000-0000-0000-0000-000000000001');
select pg_temp.refused($$select * from public.social_community_counts$$, '!privilege', 'members cannot read counts');
select pg_temp.refused($$select * from public.community_admin_list()$$, 'not_allowed', 'a member cannot list');
select pg_temp.refused($$select public.community_reach_summary()$$, '!privilege', 'a member cannot run the total directly');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select * from public.community_admin_list()$$, 'not_allowed', 'chapter leaders cannot list (owner: admins only)');
select pg_temp.refused($$select public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k = 'any'), 'count', 5)))$$, 'not_allowed', 'chapter leaders cannot enter counts');
reset role;

\echo '--- 3. an admin adds and edits; addresses are checked'
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select count(*) from public.community_admin_list()) = 33, 'admin sees the list');
insert into t select 'yt', public.community_save(null, '{"name":"FLAME PH TV","platform":"youtube","kind":"channel","url":"https://www.youtube.com/@flamephtv","metric":"subscribers","brand":"flameph","public_ok":true}');
select pg_temp.ok((select status from public.community_admin_list() where id = (select v from t where k = 'yt')) = 'draft', 'new ones start as draft');
select pg_temp.refused($$select public.community_save(null, '{"name":"Bad","platform":"facebook","kind":"group","url":"http://www.facebook.com/groups/x","metric":"members"}')$$, 'bad_url', 'http (not https) refused');
select pg_temp.refused($$select public.community_save(null, '{"name":"Bad","platform":"facebook","kind":"group","url":"https://evil.example/groups/x","metric":"members"}')$$, 'bad_url', 'a non-Facebook address for a Facebook group refused');
select pg_temp.refused($$select public.community_save(null, '{"name":"Bad","platform":"other","kind":"group","url":"javascript:alert(1)","metric":"members","platform_name":"Kumu"}')$$, 'bad_url', 'javascript: refused');
select pg_temp.refused($$select public.community_save(null, '{"name":"Twice","platform":"facebook","kind":"group","url":"https://m.facebook.com/groups/kafame/?ref=share","metric":"members"}')$$, 'duplicate_url', 'the same group with m., ?ref and / is a duplicate');
select pg_temp.refused($$select public.community_save(null, '{"name":"Twice","platform":"facebook","kind":"group","url":"https://facebook.com/groups/KaFame","metric":"members"}')$$, 'duplicate_url', 'capital letters still a duplicate');
insert into t select 'tg', public.community_save(null, '{"name":"FLAME Telegram","platform":"telegram","kind":"channel","url":"https://t.me/flameph","metric":"subscribers","account_id":"flameph"}');
select pg_temp.refused($$select public.community_save(null, '{"name":"Twice","platform":"telegram","kind":"channel","url":"https://t.me/flameph2","metric":"subscribers","account_id":"FLAMEPH"}')$$, 'duplicate_account', 'same platform account id refused');
select pg_temp.refused($$select public.community_save(null, '{"name":"Kumu","platform":"other","kind":"account","url":"https://kumu.ph/flame","metric":"followers"}')$$, '!check', 'Other platform needs its name');
select public.community_save(null, '{"name":"FLAME Kumu","platform":"other","platform_name":"Kumu","kind":"account","url":"https://kumu.ph/flame","metric":"followers"}');
reset role;

\echo '--- 4. counts: all or nothing, history kept, no edits'
insert into t select 'fg', id from public.social_communities where url = 'https://www.facebook.com/groups/federationofmsmes';
insert into t select 'fp', id from public.social_communities where url = 'https://www.facebook.com/federationofmsmes';
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k='fg'), 'count', 100), jsonb_build_object('id', (select v from t where k='yt'), 'count', -5)))$$, 'bad_count', 'a negative count stops the whole save');
select pg_temp.ok((select sum(counts_saved) from public.community_admin_list()) = 0, 'nothing saved from the refused batch');
select pg_temp.refused($$select public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k='fg'), 'count', 'abc')))$$, 'bad_count', 'letters refused');
select pg_temp.refused($$select public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k='fg'), 'count', 10, 'observed_at', (now() + interval '3 days')::text)))$$, 'future_date', 'a future date refused');
select pg_temp.ok(public.community_record_counts(jsonb_build_array(
  jsonb_build_object('id', (select v from t where k='fg'), 'count', 12000, 'observed_at', (now() - interval '60 days')::text),
  jsonb_build_object('id', (select v from t where k='fp'), 'count', 3000),
  jsonb_build_object('id', (select v from t where k='yt'), 'count', 500))) = 3, 'three counts saved in one step');
select pg_temp.ok(public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k='fg'), 'count', 11800, 'note', 'members removed spam'))) = 1, 'a decrease is accepted');
select pg_temp.ok((select count from public.community_admin_list() where id = (select v from t where k='fg')) = 11800, 'newest count is current');
select pg_temp.ok((select previous_count from public.community_admin_list() where id = (select v from t where k='fg')) = 12000, 'previous count shown');
select pg_temp.ok((select change from public.community_history((select v from t where k='fg')) limit 1) = -200, 'history shows the change');
select pg_temp.ok((select entered_by_name from public.community_history((select v from t where k='fg')) limit 1) = 'Person d1', 'history shows who entered it');
reset role;
select pg_temp.refused($$update public.social_community_counts set count = 1$$, 'append_only', 'counts cannot be edited, even with the server key');
select pg_temp.refused($$delete from public.social_community_counts$$, 'append_only', 'counts cannot be deleted, even with the server key');
select pg_temp.refused($$delete from public.social_communities where id = (select v from t where k='fg')$$, '!fk', 'a counted community cannot be deleted');

\echo '--- 5. the total: only Active + approved + included + counted'
select pg_temp.ok((pg_temp.s()->>'reach_total')::int = 7, 'drafts with counts are not in the total');
select pg_temp.act('00000000-0000-0000-0000-0000000000e1');
select public.community_set_status((select v from t where k='fg'), 'active');
select public.community_set_status((select v from t where k='yt'), 'active');
select public.community_set_status((select v from t where k='fp'), 'active');
select public.community_set_status((select v from t where k='tg'), 'active');
select public.community_save((select v from t where k='fg'), (select to_jsonb(c) || '{"public_ok":true}' from public.community_admin_list() c where c.id = (select v from t where k='fg')));
select public.community_save((select v from t where k='fp'), (select to_jsonb(c) || '{"public_ok":true,"in_total":false}' from public.community_admin_list() c where c.id = (select v from t where k='fp')));
select public.community_save((select v from t where k='tg'), (select to_jsonb(c) || '{"public_ok":true}' from public.community_admin_list() c where c.id = (select v from t where k='tg')));
reset role;
select pg_temp.ok((pg_temp.s()->>'reach_total')::int = 7 + 11800 + 500, 'total = members + group + channel (page excluded by admin, Telegram has no count)');
select pg_temp.ok((pg_temp.s()->>'communities_in_total')::int = 2, '2 in the total');
select pg_temp.ok((pg_temp.s()->>'awaiting_first_count')::int = 1, 'Telegram awaiting first count');
select pg_temp.ok(jsonb_array_length(pg_temp.s()->'communities') = 4, '4 public cards (incl. the excluded page and the uncounted Telegram)');
select pg_temp.ok((select bool_and(not (x ? 'admin_note') and not (x ? 'evidence_path')) from jsonb_array_elements(pg_temp.s()->'communities') x), 'no notes or evidence in public fields');
select pg_temp.ok((pg_temp.s()->>'older_in_total')::int = 0, 'just-verified counts are current');
select pg_temp.ok((select x->>'freshness' from jsonb_array_elements(pg_temp.s()->'communities') x where x->>'id' = (select v::text from t where k='tg')) = 'awaiting', 'Telegram shows awaiting');

\echo '--- 6. freshness 14 / 45 days; stale stays in the total; approximate flag'
-- Counts are append-only, so age them with a fresh copy of the rule numbers instead: 0 and 0 days makes everything stale.
update public.settings set value = '{"fresh_days": 0, "stale_days": 0}' where key = 'community_reach';
select pg_temp.ok((pg_temp.s()->>'stale_in_total')::int = 2, 'with a 0-day rule both counts are stale');
select pg_temp.ok((pg_temp.s()->>'reach_total')::int = 7 + 11800 + 500, 'stale counts stay in the total (owner decision)');
update public.settings set value = '{"fresh_days": 14, "stale_days": 45}' where key = 'community_reach';
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k='yt'), 'count', 1000, 'approximate', true)));
reset role;
select pg_temp.ok((pg_temp.s()->>'approximate')::boolean, 'an approximate count marks the total approximate');
select pg_temp.ok((select (x->>'total')::int from jsonb_array_elements(pg_temp.s()->'by_platform') x where x->>'platform' = 'youtube') = 1000, 'platform subtotal');

\echo '--- 7. archive and restore'
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.community_set_status((select v from t where k='yt'), 'archived');
select pg_temp.refused($$select public.community_record_counts(jsonb_build_array(jsonb_build_object('id', (select v from t where k='yt'), 'count', 5)))$$, 'archived', 'no counts for an archived one');
reset role;
select pg_temp.ok((pg_temp.s()->>'reach_total')::int = 7 + 11800, 'archived leaves the total');
select pg_temp.ok((select not public_ok from public.social_communities where id = (select v from t where k='yt')), 'archiving takes it off public display');
select pg_temp.ok((select count(*) from public.social_community_counts where community_id = (select v from t where k='yt')) = 2, 'its history is kept');
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.community_set_status((select v from t where k='yt'), 'active');
reset role;
select pg_temp.ok((select status from public.social_communities where id = (select v from t where k='yt')) = 'active', 'restored');

\echo ''
\echo 'ALL 0054 TESTS PASSED'
