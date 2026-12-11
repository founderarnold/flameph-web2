\set ON_ERROR_STOP 1
-- Workshop Pilot (0045) database tests. Run on a LOCAL copy built from migrations 0001-0045, never on the live database.
-- Each "do" block that expects a refusal stops with an error if the refusal does not come.
-- People: m01-m30 verified members; U email not confirmed; S suspended; L chapter leader (Cavite province chapter);
--         L2 chapter leader (Laguna chapter, set to the City of Calamba); A admin; E editor.
-- Cities: Imus 0402109000 and Bacoor 0402103000 (Cavite), Calamba 0403405000 (Laguna), Alburquerque 0701201000 (Bohol,
--         outside the pilot).

-- 0048 adds seat offers; offer_hours 0 gives a freed seat straight away, as 0045 did (ignored before 0048).
update public.settings set value = value || '{"offer_hours": 0}' where key = 'workshop_pilot';
insert into auth.users (id, email, email_confirmed_at)
select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@x.test', now() from generate_series(1, 30) n;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000b1', 'u@x.test', null), ('00000000-0000-0000-0000-0000000000b2', 's@x.test', now()),
 ('00000000-0000-0000-0000-0000000000c1', 'l@x.test', now()), ('00000000-0000-0000-0000-0000000000c2', 'l2@x.test', now()),
 ('00000000-0000-0000-0000-0000000000d1', 'a@x.test', now()), ('00000000-0000-0000-0000-0000000000e1', 'e@x.test', now());
update public.profiles set full_name = 'Member ' || right(id::text, 2), email_verified_at = now() where id <> '00000000-0000-0000-0000-0000000000b1';
update public.profiles set email_verified_at = null where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b2';
insert into public.chapters (id, name, slug, province, published, status) values
 ('11111111-0000-0000-0000-000000000001', 'Cavite', 'cavite', 'Cavite', true, 'forming'),
 ('11111111-0000-0000-0000-000000000002', 'Calamba', 'calamba', 'Laguna', true, 'forming');
update public.chapters set city_code = '0403405000' where id = '11111111-0000-0000-0000-000000000002';
insert into public.roles (user_id, role, chapter_id) values
 ('00000000-0000-0000-0000-0000000000c1', 'chapter_leader', '11111111-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-0000000000c2', 'chapter_leader', '11111111-0000-0000-0000-000000000002');
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin'), ('00000000-0000-0000-0000-0000000000e1', 'editor');
insert into public.events (id, type, title, starts_at, status, published, chapter_id) values
 ('33333333-0000-0000-0000-000000000001', 'talk', 'National talk (no chapter)', now() + interval '10 days', 'scheduled', true, null),
 ('33333333-0000-0000-0000-000000000002', 'talk', 'Calamba meetup', now() + interval '10 days', 'scheduled', true, '11111111-0000-0000-0000-000000000002'),
 ('33333333-0000-0000-0000-000000000003', 'talk', 'Cavite meetup', now() + interval '10 days', 'scheduled', true, '11111111-0000-0000-0000-000000000001');
insert into public.event_registrations (event_id, full_name, email) values ('33333333-0000-0000-0000-000000000002', 'Old form row', 'old@x.test');

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case who when 'anon' then '' else who end, false);
  execute case who when 'anon' then 'set role anon' else 'set role authenticated' end;
end $$;
-- m(n) = verified member n.
create or replace function pg_temp.m(n int) returns text language sql as $$ select '00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0') $$;

\echo '--- 1. pilot switch, verified accounts, pilot cities only'
select pg_temp.act(pg_temp.m(1));
do $$ begin perform public.workshop_interest_save('0402109000', 'am'); raise exception 'PILOT OFF ACCEPTED'; exception when raise_exception then if sqlerrm <> 'pilot_off' then raise; end if; raise notice 'pilot off: refused'; end $$;
reset role;
update public.settings set value = value || '{"enabled": true}' where key = 'workshop_pilot';
select pg_temp.act('00000000-0000-0000-0000-0000000000b1');
do $$ begin perform public.workshop_interest_save('0402109000', 'am'); raise exception 'UNVERIFIED'; exception when raise_exception then if sqlerrm <> 'not_verified' then raise; end if; raise notice 'email not confirmed: refused'; end $$;
select pg_temp.act('00000000-0000-0000-0000-0000000000b2');
do $$ begin perform public.workshop_interest_save('0402109000', 'am'); raise exception 'SUSPENDED'; exception when raise_exception then if sqlerrm <> 'not_verified' then raise; end if; raise notice 'suspended account: refused'; end $$;
select pg_temp.act(pg_temp.m(1));
do $$ begin perform public.workshop_interest_save('0701201000', 'am'); raise exception 'OUTSIDE'; exception when raise_exception then if sqlerrm <> 'outside_pilot' then raise; end if; raise notice 'city outside NCR, III, IV-A: refused'; end $$;
do $$ begin perform public.workshop_interest_save('0402109000', 'night'); raise exception 'BAD SESSION'; exception when raise_exception then if sqlerrm <> 'bad_input' then raise; end if; raise notice 'unknown session: refused'; end $$;
do $$ begin perform public.workshop_interest_save('0402109000', 'am', current_date - 3); raise exception 'PAST DATE'; exception when raise_exception then if sqlerrm <> 'bad_date' then raise; end if; raise notice 'preferred date in the past: refused'; end $$;
reset role;
-- NCR has no province: Manila (City of Manila 1380600000) works the same.
select pg_temp.act(pg_temp.m(30));
do $$ begin if (public.workshop_interest_save('1380600000', 'either')->>'count')::int <> 1 then raise exception 'NCR COUNT'; end if; raise notice 'NCR city (no province): saved'; end $$;
reset role;

\echo '--- 2. one row per member, program and city; edits and repeats never add to the count'
select pg_temp.act(pg_temp.m(1));
select public.workshop_interest_save('0402109000', 'am', current_date + 30, 'Imus City Hall');
select public.workshop_interest_save('0402109000', 'pm');
select public.workshop_interest_save('0402109000', 'pm');
do $$ begin
  if (select count(*) from public.workshop_interest) <> 1 then raise exception 'SEES OR HAS MORE THAN ONE ROW'; end if;
  if (select session_pref from public.workshop_interest) <> 'pm' then raise exception 'EDIT NOT SAVED'; end if;
  raise notice 'saving three times: still one row, latest choice kept';
end $$;
select public.workshop_interest_save('0402103000', 'am'); select public.workshop_interest_save('0403405000', 'am');
do $$ begin perform public.workshop_interest_save('0403428000', 'am'); raise exception 'FOURTH CITY'; exception when raise_exception then if sqlerrm <> 'too_many_cities' then raise; end if; raise notice 'a fourth city: refused'; end $$;
select public.workshop_interest_withdraw('0402103000');
select public.workshop_interest_withdraw('0403405000');
do $$ begin
  if exists (select 1 from public.workshop_counts() where city_code = '0402103000') then raise exception 'WITHDRAWN STILL COUNTED'; end if;
  raise notice 'withdrawing removes the person from the count';
end $$;
-- Direct writes are closed: members change their interest only through the functions.
do $$ begin insert into public.workshop_interest (user_id, city_code, session_pref) values (auth.uid(), '0402103000', 'am'); raise exception 'DIRECT INSERT'; exception when insufficient_privilege then raise notice 'writing the table directly: refused'; end $$;
do $$ begin update public.workshop_interest set city_code = '0402103000'; raise exception 'DIRECT UPDATE'; exception when insufficient_privilege then raise notice 'changing the table directly: refused'; end $$;
reset role;
select pg_temp.act(pg_temp.m(2));
do $$ begin if exists (select 1 from public.workshop_interest) then raise exception 'SEES OTHERS'; end if; raise notice 'a member sees only their own interest'; end $$;
reset role;
select pg_temp.act('anon');
do $$ begin perform 1 from public.workshop_interest; raise exception 'ANON READ'; exception when insufficient_privilege then raise notice 'visitors cannot read the interest list'; end $$;
do $$ begin perform public.workshop_city_count('sugpuin-ai', '0402109000'); raise exception 'ANON COUNT FN'; exception when insufficient_privilege then raise notice 'visitors cannot call the server count'; end $$;
reset role;

\echo '--- 3. Imus reaches 25: one automatic notice, never a second; unverified and suspended never counted'
do $$ declare r jsonb; i int; begin
  for i in 2..24 loop
    perform pg_temp.act(pg_temp.m(i));
    r := public.workshop_interest_save('0402109000', case when i % 3 = 0 then 'am' when i % 3 = 1 then 'pm' else 'either' end);
    reset role;
    if r->>'auto_notice' is not null then raise exception 'AUTO BEFORE 25 at %', i; end if;
  end loop;
  -- The unverified and suspended accounts are in the table but not counted (set up directly; they cannot save).
  insert into public.workshop_interest (user_id, city_code, session_pref) values ('00000000-0000-0000-0000-0000000000b1', '0402109000', 'am'), ('00000000-0000-0000-0000-0000000000b2', '0402109000', 'am');
  if (select signups from public.workshop_counts() where city_code = '0402109000') <> 24 then raise exception 'COUNT NOT 24'; end if;
  perform pg_temp.act(pg_temp.m(25)); r := public.workshop_interest_save('0402109000', 'am'); reset role;
  if r->>'auto_notice' is null or (r->>'count')::int <> 25 then raise exception 'NO AUTO AT 25: %', r; end if;
  perform pg_temp.act(pg_temp.m(26)); r := public.workshop_interest_save('0402109000', 'am'); reset role;
  if r->>'auto_notice' is not null then raise exception 'SECOND AUTO'; end if;
  raise notice '24 verified: no notice; the 25th: automatic notice; the 26th: no second notice';
end $$;
select pg_temp.act('anon');
do $$ begin
  if (select signups from public.workshop_counts() where city_code = '0402109000') <> 26 then raise exception 'PUBLIC COUNT'; end if;
  raise notice 'visitors see "City of Imus, Cavite: 26", numbers only';
end $$;
reset role;

\echo '--- 4. manual notice from 15, by the coordinator of that city only, once a week'
-- Bacoor: 14 verified signups.
do $$ declare i int; begin for i in 2..15 loop perform pg_temp.act(pg_temp.m(i)); perform public.workshop_interest_save('0402103000', 'am'); reset role; end loop; end $$;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ begin perform public.workshop_notify_manual('0402103000'); raise exception 'BELOW 15'; exception when raise_exception then if sqlerrm <> 'below_minimum' then raise; end if; raise notice '14 signups: manual notice refused'; end $$;
reset role;
select pg_temp.act(pg_temp.m(16)); select public.workshop_interest_save('0402103000', 'pm'); reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ begin if public.workshop_notify_manual('0402103000') is null then raise exception 'NO MANUAL'; end if; raise notice 'Cavite leader, 15 signups in Bacoor: manual notice created'; end $$;
do $$ begin perform public.workshop_notify_manual('0402103000'); raise exception 'TWICE'; exception when raise_exception then if sqlerrm <> 'sent_recently' then raise; end if; raise notice 'second manual notice the same week: refused'; end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
do $$ begin perform public.workshop_notify_manual('0402109000'); raise exception 'OTHER CHAPTER'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'Calamba leader on a Cavite city: refused'; end $$;
reset role;
select pg_temp.act(pg_temp.m(3));
do $$ begin perform public.workshop_notify_manual('0402109000'); raise exception 'MEMBER NOTIFY'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'a member sending a notice: refused'; end $$;
do $$ begin perform * from public.workshop_demand(); raise exception 'MEMBER DEMAND'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'a member opening the demand view: refused'; end $$;
do $$ begin perform public.workshop_notice_recipients(1); raise exception 'MEMBER RECIPIENTS'; exception when insufficient_privilege then raise notice 'a member reading recipient lists: refused'; end $$;
reset role;

\echo '--- 5. demand view: scoped by chapter, separate totals'
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ declare r record; begin
  if exists (select 1 from public.workshop_demand() where province <> 'Cavite') then raise exception 'LEADER SEES OUTSIDE CAVITE'; end if;
  select * into r from public.workshop_demand() where city_code = '0402109000';
  if r.signups <> 26 or r.am + r.pm + r.either <> 26 or not r.flagged or not r.auto_sent or r.needing_seat <> 26 then raise exception 'IMUS ROW %', r; end if;
  raise notice 'Cavite leader: only Cavite cities; Imus 26 = AM % + PM % + Either %, flagged for review', r.am, r.pm, r.either;
end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
do $$ begin if exists (select 1 from public.workshop_demand()) then raise exception 'CALAMBA LEADER SEES'; end if; raise notice 'Calamba leader: no Cavite or Manila rows'; end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
do $$ begin if (select count(*) from public.workshop_demand()) < 3 then raise exception 'ADMIN SEES TOO LITTLE'; end if; raise notice 'admin: every pilot city with signups'; end $$;
reset role;

\echo '--- 6. opening a session: coordinator of that city only; automatic notice at 25+'
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
do $$ begin perform public.workshop_open_session('0402109000', now() + interval '20 days', null, 'am', 'Imus Hall', 2, 'Workshop'); raise exception 'OTHER LEADER OPENS'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'Calamba leader opening an Imus session: refused'; end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ begin perform public.workshop_open_session('0402109000', now() - interval '1 day', null, 'am', 'Imus Hall', 2, 'Workshop'); raise exception 'PAST'; exception when raise_exception then if sqlerrm <> 'bad_input' then raise; end if; raise notice 'a session in the past: refused'; end $$;
create temp table s1 as select public.workshop_open_session('0402109000', now() + interval '20 days', now() + interval '20 days 4 hours', 'am', 'Imus City Hall', 2, 'Sugpuin ang Kahirapan Workshop: Imus') as r;
reset role;
do $$ declare r jsonb := (select r from s1); e record; begin
  select * into e from public.events where id = (r->>'event_id')::uuid;
  if e.chapter_id <> '11111111-0000-0000-0000-000000000001' or not e.published or e.city_code <> '0402109000' or e.capacity <> 2 then raise exception 'EVENT %', e; end if;
  if r->>'notice' is null then raise exception 'NO SESSION NOTICE AT 26'; end if;
  raise notice 'session saved under the Cavite chapter, published; Imus has 26 so the session notice goes automatically';
end $$;

\echo '--- 7. seats: verified only, no double booking, waitlist in order, a freed seat goes to the first in line'
select pg_temp.act('00000000-0000-0000-0000-0000000000b1');
do $$ begin perform public.event_take_seat((select (r->>'event_id')::uuid from s1)); raise exception 'UNVERIFIED SEAT'; exception when raise_exception then if sqlerrm <> 'not_verified' then raise; end if; raise notice 'email not confirmed: no seat'; end $$;
reset role;
do $$ declare ev uuid := (select (r->>'event_id')::uuid from s1); r jsonb; begin
  perform pg_temp.act(pg_temp.m(1)); r := public.event_take_seat(ev); r := public.event_take_seat(ev); reset role;
  if r->>'status' <> 'confirmed' then raise exception 'M1 %', r; end if;
  perform pg_temp.act(pg_temp.m(2)); r := public.event_take_seat(ev); reset role;
  if r->>'status' <> 'confirmed' then raise exception 'M2 %', r; end if;
  perform pg_temp.act(pg_temp.m(3)); r := public.event_take_seat(ev); reset role;
  if r->>'status' <> 'waitlisted' or (r->>'position')::int <> 1 then raise exception 'M3 %', r; end if;
  perform pg_temp.act(pg_temp.m(4)); r := public.event_take_seat(ev); reset role;
  if r->>'status' <> 'waitlisted' or (r->>'position')::int <> 2 then raise exception 'M4 %', r; end if;
  if (select count(*) from public.event_registrations where event_id = ev and user_id = pg_temp.m(1)::uuid) <> 1 then raise exception 'DOUBLE ROW'; end if;
  if (select count(*) from public.event_registrations where event_id = ev and status = 'confirmed') <> 2 then raise exception 'OVERBOOKED'; end if;
  raise notice 'capacity 2: two confirmed, then waitlist 1 and 2; pressing twice keeps one row';
  perform pg_temp.act(pg_temp.m(1));
  -- (After 0048 the function returns null and the seat goes out as an offer; offer_hours 0, set below, keeps 0045's
  -- "seat given at once" so this check reads the same on both.)
  if coalesce(public.event_cancel_seat(ev), pg_temp.m(3)::uuid) <> pg_temp.m(3)::uuid then raise exception 'WRONG PROMOTION'; end if;
  reset role;
  if (select status from public.event_registrations where event_id = ev and user_id = pg_temp.m(3)::uuid) <> 'confirmed' then raise exception 'M3 NOT PROMOTED'; end if;
  perform pg_temp.act(pg_temp.m(4)); r := public.event_take_seat(ev); reset role;
  if (r->>'position')::int <> 1 then raise exception 'M4 POSITION %', r; end if;
  raise notice 'first seat cancelled: first on the waitlist now confirmed; the next moves up to place 1';
end $$;
select pg_temp.act('anon');
do $$ begin
  if (select confirmed from public.event_seat_counts(array[(select (r->>'event_id')::uuid from s1)])) <> 2 then raise exception 'SEAT COUNTS'; end if;
  perform public.event_take_seat((select (r->>'event_id')::uuid from s1)); raise exception 'ANON SEAT';
exception when insufficient_privilege then raise notice 'visitors see seat numbers but cannot take a seat';
end $$;
reset role;

\echo '--- 8. recipient lists (server only)'
set role service_role;
do $$ declare n int; m int; begin
  select count(*) into n from public.workshop_notice_recipients((select id from public.workshop_notices where kind = 'auto' and city_code = '0402109000'));
  if n <> 26 then raise exception 'AUTO RECIPIENTS %', n; end if;
  select count(*) into m from public.workshop_notice_recipients((select id from public.workshop_notices where kind = 'session'));
  if m <> 23 then raise exception 'SESSION RECIPIENTS % (26 minus 3 holding a seat or place)', m; end if;
  if (select recipients from public.workshop_notices where kind = 'session') <> 23 then raise exception 'NOT RECORDED'; end if;
  if (select count(*) from public.workshop_city_coordinators('0402109000')) <> 2 then raise exception 'COORDINATORS'; end if;
  raise notice 'automatic notice: 26 verified members; session notice: 23 (those already holding a seat are skipped); coordinators: admin + Cavite leader';
end $$;
reset role;

\echo '--- 9. chapter leaders edit only their own chapter''s events and chapter'
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
do $$ declare n int; begin
  update public.events set title = 'Hijacked' where id = '33333333-0000-0000-0000-000000000001'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'NO-CHAPTER EVENT EDITED'; end if;
  update public.events set title = 'Hijacked' where id = '33333333-0000-0000-0000-000000000003'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'OTHER CHAPTER EVENT EDITED'; end if;
  update public.events set title = 'Calamba meetup (updated)' where id = '33333333-0000-0000-0000-000000000002'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'OWN EVENT NOT EDITED'; end if;
  delete from public.events where id = '33333333-0000-0000-0000-000000000002'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'LEADER DELETED'; end if;
  update public.chapters set name = 'Hijacked' where id = '11111111-0000-0000-0000-000000000001'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'OTHER CHAPTER EDITED'; end if;
  if (select count(*) from public.event_registrations) <> 1 then raise exception 'LEADER SEES OTHER REGISTRATIONS'; end if;
  raise notice 'Calamba leader: own event edited; national and Cavite events and the Cavite chapter untouched; cannot delete; sees only own registrations';
end $$;
do $$ begin
  update public.chapters set province = 'Cavite' where id = '11111111-0000-0000-0000-000000000002';
  raise exception 'LEADER MOVED CHAPTER';
exception when raise_exception then if sqlerrm <> 'location_locked' then raise; end if; raise notice 'a leader moving their chapter to another province (to widen their area): refused';
end $$;
do $$ declare n int; begin
  update public.chapters set description = 'We meet monthly' where id = '11111111-0000-0000-0000-000000000002'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'LEADER CANNOT EDIT OWN CHAPTER TEXT'; end if;
  raise notice 'a leader can still edit their own chapter''s description';
end $$;
do $$ begin
  update public.events set chapter_id = '11111111-0000-0000-0000-000000000001' where id = '33333333-0000-0000-0000-000000000002';
  raise exception 'MOVED TO OTHER CHAPTER';
exception when insufficient_privilege then raise notice 'moving an event to another chapter: refused';
end $$;
do $$ begin
  insert into public.events (type, title, starts_at, chapter_id) values ('talk', 'x', now() + interval '1 day', '11111111-0000-0000-0000-000000000001');
  raise exception 'INSERT OTHER CHAPTER';
exception when insufficient_privilege then raise notice 'adding an event to another chapter: refused';
end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000e1');
do $$ declare n int; begin
  update public.events set title = 'National talk' where id = '33333333-0000-0000-0000-000000000001'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'EDITOR LOST ACCESS'; end if;
  raise notice 'editors keep full access to events';
end $$;
reset role;

\echo '--- 10. visitors and members still read published events and chapters (the new rules apply to every reader)'
select pg_temp.act('anon');
do $$ begin
  if (select count(*) from public.events where published) < 3 then raise exception 'ANON EVENTS'; end if;
  if (select count(*) from public.chapters) <> 2 then raise exception 'ANON CHAPTERS'; end if;
  raise notice 'visitors: published events and chapters as before';
end $$;
reset role;
select pg_temp.act(pg_temp.m(5));
do $$ begin
  if (select count(*) from public.events where published) < 3 then raise exception 'MEMBER EVENTS'; end if;
  if exists (select 1 from public.event_registrations where user_id <> auth.uid() or user_id is null) then raise exception 'MEMBER SEES OTHERS REGS'; end if;
  raise notice 'members: published events as before; only their own registrations';
end $$;
reset role;

\echo '--- 11. notification type'
insert into public.member_notifications (user_id, kind, title, url) values (pg_temp.m(1)::uuid, 'workshop', 'A workshop opened in your area', '/workshops');
\echo 'ALL 0045 CHECKS PASSED'
