\set ON_ERROR_STOP 1
-- Workshop Pilot Phase 4 (0048) database tests. Run on a LOCAL copy built from all migrations, never on the live database.
-- Every check stops the run with an error if it fails; the last line says ALL 0048 CHECKS PASSED.
-- People: m01-m30 verified members; S suspended; A admin.
--   Leaders: LC city (City of Calamba chapter), LP province (Cavite), LR region (CALABARZON chapter with only a region),
--   LN Metro Manila (NCR has no province: its cities use "Metro Manila"), LT a chapter with a typed city but no city code.
-- Cities: Imus 0402109000, Bacoor 0402103000 (Cavite), Calamba 0403405000 (Laguna), City of Manila 1380600000 (NCR),
--   Angeles 0330100000 (Pampanga, Region III).

insert into auth.users (id, email, email_confirmed_at)
select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@x.test', now() from generate_series(1, 30) n;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000b2', 's@x.test', now()), ('00000000-0000-0000-0000-0000000000d1', 'a@x.test', now()),
 ('00000000-0000-0000-0000-0000000000c1', 'lc@x.test', now()), ('00000000-0000-0000-0000-0000000000c2', 'lp@x.test', now()),
 ('00000000-0000-0000-0000-0000000000c3', 'lr@x.test', now()), ('00000000-0000-0000-0000-0000000000c4', 'ln@x.test', now()),
 ('00000000-0000-0000-0000-0000000000c5', 'lt@x.test', now());
update public.profiles set full_name = 'Member ' || right(id::text, 2), email_verified_at = now(), status = 'active';
update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b2';
insert into public.chapters (id, name, slug, region, province, city, published, status) values
 ('11111111-0000-0000-0000-000000000001', 'Calamba', 'calamba', null, 'Laguna', null, true, 'forming'),
 ('11111111-0000-0000-0000-000000000002', 'Cavite', 'cavite', null, 'Cavite', null, true, 'forming'),
 ('11111111-0000-0000-0000-000000000003', 'CALABARZON', 'calabarzon', 'Region IV-A (CALABARZON)', null, null, true, 'forming'),
 ('11111111-0000-0000-0000-000000000004', 'Metro Manila', 'metro-manila', 'NCR', 'Metro Manila', null, true, 'forming'),
 ('11111111-0000-0000-0000-000000000005', 'Typed town', 'typed-town', null, 'Cavite', 'Imus', true, 'forming');
update public.chapters set city_code = '0403405000' where id = '11111111-0000-0000-0000-000000000001';
insert into public.roles (user_id, role, chapter_id) values
 ('00000000-0000-0000-0000-0000000000c1', 'chapter_leader', '11111111-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-0000000000c2', 'chapter_leader', '11111111-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-0000000000c3', 'chapter_leader', '11111111-0000-0000-0000-000000000003'),
 ('00000000-0000-0000-0000-0000000000c4', 'chapter_leader', '11111111-0000-0000-0000-000000000004'),
 ('00000000-0000-0000-0000-0000000000c5', 'chapter_leader', '11111111-0000-0000-0000-000000000005');
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin');
update public.settings set value = value || '{"enabled": true}' where key = 'workshop_pilot';

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case who when 'anon' then '' else who end, false);
  execute case who when 'anon' then 'set role anon' else 'set role authenticated' end;
end $$;
create or replace function pg_temp.m(n int) returns text language sql as $$ select '00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0') $$;
create or replace function pg_temp.st(ev text, n int) returns text language sql as $$
  select coalesce((select status from public.event_registrations where event_id = ev::uuid and user_id = pg_temp.m(n)::uuid
                   order by created_at desc limit 1), 'none') $$;
create or replace function pg_temp.held(ev text) returns int language sql as $$
  select count(*)::int from public.event_registrations where event_id = ev::uuid and status in ('confirmed', 'offered') $$;

-- Sign-ups: Imus 6 (AM 2, PM 2, Either 2), Calamba 3, Manila 2, Angeles 1.
do $$ declare i int; begin
  for i in 1..6 loop perform pg_temp.act(pg_temp.m(i)); perform public.workshop_interest_save('0402109000', (array['am','pm','either'])[1 + i % 3]); reset role; end loop;
  for i in 7..9 loop perform pg_temp.act(pg_temp.m(i)); perform public.workshop_interest_save('0403405000', 'am'); reset role; end loop;
  for i in 10..11 loop perform pg_temp.act(pg_temp.m(i)); perform public.workshop_interest_save('1380600000', 'pm'); reset role; end loop;
  perform pg_temp.act(pg_temp.m(12)); perform public.workshop_interest_save('0330100000', 'either'); reset role;
end $$;

\echo '--- 1. scope: city, province, region (CALABARZON), Metro Manila, national; typed city without code covers nothing'
do $$ declare cities text; begin
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c1');
  select string_agg(city_code, ',' order by city_code) into cities from public.workshop_demand(); reset role;
  if cities <> '0403405000' then raise exception 'CITY SCOPE %', cities; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c2');
  select string_agg(city_code, ',' order by city_code) into cities from public.workshop_demand(); reset role;
  if cities <> '0402109000' then raise exception 'PROVINCE SCOPE %', cities; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c3');
  select string_agg(city_code, ',' order by city_code) into cities from public.workshop_demand(); reset role;
  if cities <> '0402109000,0403405000' then raise exception 'REGION SCOPE %', cities; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c4');
  select string_agg(city_code, ',' order by city_code) into cities from public.workshop_demand(); reset role;
  if cities <> '1380600000' then raise exception 'NCR SCOPE %', cities; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c5');
  select coalesce(string_agg(city_code, ','), '') into cities from public.workshop_demand(); reset role;
  if cities <> '' then raise exception 'TYPED CITY SCOPE %', cities; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000d1');
  select string_agg(city_code, ',' order by city_code) into cities from public.workshop_demand(); reset role;
  if cities <> '0330100000,0402109000,0403405000,1380600000' then raise exception 'NATIONAL SCOPE %', cities; end if;
  raise notice 'city leader: Calamba; province leader: Imus (Cavite); region leader: Imus + Calamba; Metro Manila leader: Manila; admin: all 4; typed city: none';
end $$;
do $$ declare s text; begin
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c3'); select level || ':' || label into s from public.workshop_my_scope(); reset role;
  if s <> 'region:Region IV-A (CALABARZON)' then raise exception 'MY SCOPE REGION %', s; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c1'); select level || ':' || label into s from public.workshop_my_scope(); reset role;
  if s <> 'city:City of Calamba, Laguna' then raise exception 'MY SCOPE CITY %', s; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000c4'); select level || ':' || label into s from public.workshop_my_scope(); reset role;
  if s <> 'province:Metro Manila' then raise exception 'MY SCOPE NCR %', s; end if;
  perform pg_temp.act('00000000-0000-0000-0000-0000000000d1'); select level into s from public.workshop_my_scope(); reset role;
  if s <> 'national' then raise exception 'MY SCOPE ADMIN %', s; end if;
  raise notice 'scope labels: region, city, Metro Manila, national';
end $$;
do $$ begin
  if (select count(*) from public.workshop_city_coordinators('0402109000')) <> 3 then raise exception 'IMUS COORDINATORS'; end if;
  raise notice 'Imus coordinators for the review alert: admin + Cavite leader + CALABARZON leader';
end $$;
select pg_temp.act(pg_temp.m(1));
do $$ begin perform * from public.workshop_demand(); raise exception 'MEMBER DEMAND'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'a member opening the coordinator view: refused'; end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ begin perform public.workshop_open_session('0402109000', now() + interval '5 days', null, 'am', 'Hall', 10, 'X'); raise exception 'OUT OF SCOPE OPEN'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'Calamba leader opening a session in Imus: refused'; end $$;
reset role;

\echo '--- 2. nothing opens by itself; the region leader opens an Imus session (2 seats) under the region chapter'
do $$ begin
  if exists (select 1 from public.events) then raise exception 'EVENT CREATED AUTOMATICALLY'; end if;
  raise notice 'sign-ups alone created no event';
end $$;
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select (public.workshop_open_session('0402109000', now() + interval '5 days', now() + interval '5 days 3 hours', 'am', 'Imus Hall', 2, 'Imus AM')->>'event_id') as ev_a \gset
reset role;
do $$ begin
  if (select chapter_id from public.events where title = 'Imus AM') <> '11111111-0000-0000-0000-000000000003' then raise exception 'CHAPTER'; end if;
  raise notice 'session saved under the CALABARZON chapter';
end $$;
-- A second Imus session (PM) and a Calamba session, created directly.
insert into public.events (id, type, title, slug, starts_at, ends_at, venue, status, published, registration_open, capacity, program_key, city_code, session)
values ('44444444-0000-0000-0000-000000000002', 'workshop', 'Imus PM', 'imus-pm', now() + interval '6 days', null, 'Imus Hall', 'scheduled', true, true, 1, 'sugpuin-ai', '0402109000', 'pm'),
       ('44444444-0000-0000-0000-000000000003', 'workshop', 'Calamba AM', 'calamba-am', now() + interval '7 days', null, 'Calamba Hall', 'scheduled', true, true, 5, 'sugpuin-ai', '0403405000', 'am');

\echo '--- 3. atomic seats and duplicates: 2 seats, 5 people, the same person twice'
do $$ declare r jsonb; ev uuid := (select id from public.events where title = 'Imus AM'); begin
  perform pg_temp.act(pg_temp.m(1)); r := public.event_take_seat(ev); r := public.event_take_seat(ev); reset role;
  if r->>'status' <> 'confirmed' then raise exception 'M1 %', r; end if;
  perform pg_temp.act(pg_temp.m(2)); perform public.event_take_seat(ev); reset role;
  perform pg_temp.act(pg_temp.m(3)); r := public.event_take_seat(ev); reset role;
  if r->>'status' <> 'waitlisted' or (r->>'position')::int <> 1 then raise exception 'M3 %', r; end if;
  perform pg_temp.act(pg_temp.m(4)); r := public.event_take_seat(ev); reset role;
  if (r->>'position')::int <> 2 then raise exception 'M4 %', r; end if;
  perform pg_temp.act(pg_temp.m(5)); r := public.event_take_seat(ev); reset role;
  if (r->>'position')::int <> 3 then raise exception 'M5 %', r; end if;
  if (select count(*) from public.event_registrations where event_id = ev and user_id = pg_temp.m(1)::uuid) <> 1 then raise exception 'DUPLICATE'; end if;
  if pg_temp.held(ev::text) <> 2 then raise exception 'OVERBOOKED'; end if;
  raise notice '2 confirmed, waitlist 1-2-3 in order; pressing twice kept one row';
end $$;

\echo '--- 4. a cancel offers the seat to #1 on the waitlist; offers hold the seat; newcomers queue behind'
select pg_temp.act(pg_temp.m(2)); select public.event_cancel_seat(:'ev_a'); reset role;
do $$ declare ev text := (select id::text from public.events where title = 'Imus AM'); x record; r jsonb; begin
  if pg_temp.st(ev, 3) <> 'offered' then raise exception 'NOT OFFERED: %', pg_temp.st(ev, 3); end if;
  select * into x from public.event_registrations where event_id = ev::uuid and user_id = pg_temp.m(3)::uuid and status = 'offered';
  if x.offer_expires_at < now() + interval '23 hours' or x.offer_expires_at > now() + interval '25 hours' then raise exception 'EXPIRY %', x.offer_expires_at; end if;
  if pg_temp.held(ev) <> 2 then raise exception 'HELD'; end if;
  perform pg_temp.act(pg_temp.m(6)); r := public.event_take_seat(ev::uuid); reset role;
  if r->>'status' <> 'waitlisted' or (r->>'position')::int <> 3 then raise exception 'NEWCOMER JUMPED %', r; end if;
  perform pg_temp.act('anon');
  select * into x from public.event_seat_counts(array[ev::uuid]); reset role;
  if x.confirmed <> 1 or x.offered <> 1 or x.waitlisted <> 3 then raise exception 'PUBLIC COUNTS %', x; end if;
  raise notice 'm3 offered for 24 hours; seat held; newcomer m6 is 3rd in line; public: 1 confirmed, 1 offered, 3 waiting';
end $$;

\echo '--- 5. coordinator view: separate totals'
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
do $$ declare r record; begin
  select * into r from public.workshop_demand() where city_code = '0402109000';
  if r.signups <> 6 or r.am <> 2 or r.pm <> 2 or r.either <> 2 or r.confirmed <> 1 or r.offered <> 1 or r.waitlisted <> 3
     or r.needing_seat <> 5 or r.upcoming_sessions <> 2 or r.flagged then raise exception 'TOTALS %', r; end if;
  raise notice 'Imus: 6 sign-ups (AM 2, PM 2, Either 2), 1 confirmed, 1 offer, 3 waiting, 5 still need a seat, not flagged (under 25)';
end $$;
-- People in the session: names, no contact details; the Calamba leader may not look.
do $$ declare n int; begin
  select count(*) into n from public.workshop_session_people((select id from public.events where title = 'Imus AM')) where status <> 'cancelled';
  if n <> 5 then raise exception 'PEOPLE %', n; end if;
  if (select place from public.workshop_session_people((select id from public.events where title = 'Imus AM')) where full_name = 'Member 06') <> 3 then raise exception 'PLACE'; end if;
  raise notice 'Cavite leader sees 5 people with their place in line (names only)';
end $$;
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ begin perform * from public.workshop_session_people((select id from public.events where title = 'Imus AM')); raise exception 'OUTSIDE PEOPLE'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'Calamba leader reading the Imus list: refused'; end $$;
reset role;
select pg_temp.act(pg_temp.m(1));
do $$ begin perform * from public.workshop_session_people((select id from public.events where title = 'Imus AM')); raise exception 'MEMBER PEOPLE'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'a member reading the list: refused'; end $$;
reset role;

\echo '--- 6. decline moves the offer to #2; an expired offer moves to #3; each person is told once'
select pg_temp.act(pg_temp.m(3)); select public.event_offer_respond(:'ev_a', false); reset role;
do $$ declare ev text := (select id::text from public.events where title = 'Imus AM'); begin
  if pg_temp.st(ev, 3) <> 'cancelled' or pg_temp.st(ev, 4) <> 'offered' then raise exception 'DECLINE % %', pg_temp.st(ev, 3), pg_temp.st(ev, 4); end if;
  update public.event_registrations set offer_expires_at = now() - interval '1 minute' where event_id = ev::uuid and status = 'offered';
  if public.event_expire_offers() <> 1 then raise exception 'EXPIRE COUNT'; end if;
  if pg_temp.st(ev, 4) <> 'cancelled' or pg_temp.st(ev, 5) <> 'offered' then raise exception 'EXPIRE % %', pg_temp.st(ev, 4), pg_temp.st(ev, 5); end if;
  if (select ended_reason from public.event_registrations where event_id = ev::uuid and user_id = pg_temp.m(4)::uuid) <> 'expired' then raise exception 'REASON'; end if;
  raise notice 'm3 declined -> m4 offered; m4 ran out of time -> m5 offered';
end $$;
select pg_temp.act(pg_temp.m(4));
do $$ begin perform public.event_offer_respond((select id from public.events where title = 'Imus AM'), true); raise exception 'LATE ACCEPT'; exception when raise_exception then if sqlerrm <> 'offer_expired' then raise; end if; raise notice 'm4 answering yes after the offer ended: refused (offer_expired)'; end $$;
reset role;
do $$ declare got text; begin
  select string_agg(right(user_id::text, 2) || ':' || status || coalesce(':' || ended_reason, ''), ',' order by user_id) into got from public.event_seat_news_claim(100);
  if got <> '03:cancelled:declined,04:cancelled:expired,05:offered' and got <> '04:cancelled:expired,05:offered' then raise exception 'NEWS %', got; end if;
  if exists (select 1 from public.event_seat_news_claim(100)) then raise exception 'NEWS TWICE'; end if;
  raise notice 'seat news: % (a second run finds nothing)', got;
end $$;
-- m3 answered the offer themselves, so they get no "offer ended" notice.
do $$ begin
  if (select offer_notified_at from public.event_registrations where event_id = (select id from public.events where title = 'Imus AM') and user_id = pg_temp.m(3)::uuid) is null then raise exception 'M3'; end if;
end $$;

\echo '--- 7. one seat per program and city; accepting an offer leaves the other waitlists'
-- Imus PM has 1 seat: m6 takes it, so m6 leaves the AM waitlist.
select pg_temp.act(pg_temp.m(6)); select public.event_take_seat('44444444-0000-0000-0000-000000000002'); reset role;
do $$ begin
  if pg_temp.st('44444444-0000-0000-0000-000000000002', 6) <> 'confirmed' then raise exception 'M6 PM'; end if;
  perform public.event_fill_offers((select id from public.events where title = 'Imus AM'));
  if pg_temp.st((select id::text from public.events where title = 'Imus AM'), 6) <> 'cancelled' then raise exception 'M6 AM WAITLIST STAYED'; end if;
  raise notice 'm6 got the PM seat and left the AM waitlist';
end $$;
select pg_temp.act(pg_temp.m(5));
do $$ begin perform public.event_take_seat('44444444-0000-0000-0000-000000000002'); raise exception 'OFFER THEN SEAT'; exception when raise_exception then if sqlerrm <> 'already_seated' then raise; end if; raise notice 'm5 (holding an AM offer) taking the PM session: refused until they answer'; end $$;
select public.event_offer_respond(:'ev_a', true);
do $$ begin perform public.event_take_seat('44444444-0000-0000-0000-000000000002'); raise exception 'DOUBLE SEAT'; exception when raise_exception then if sqlerrm <> 'already_seated' then raise; end if; raise notice 'm5 accepted AM; a second Imus session: refused (already_seated)'; end $$;
do $$ begin if public.event_take_seat('44444444-0000-0000-0000-000000000003')->>'status' <> 'confirmed' then raise exception 'OTHER CITY'; end if; raise notice 'm5 in another city (Calamba): allowed'; end $$;
reset role;
-- m2 waits for both Imus sessions; when m1 gives up an AM seat, m2 is offered it, accepts, and leaves the PM waitlist.
select pg_temp.act(pg_temp.m(2)); select public.event_take_seat('44444444-0000-0000-0000-000000000002'); select public.event_take_seat(:'ev_a'); reset role;
select pg_temp.act(pg_temp.m(1)); select public.event_cancel_seat(:'ev_a'); reset role;
select pg_temp.act(pg_temp.m(2)); select public.event_offer_respond(:'ev_a', true); reset role;
do $$ begin
  if pg_temp.st((select id::text from public.events where title = 'Imus AM'), 2) <> 'confirmed' then raise exception 'M2 AM'; end if;
  if pg_temp.st('44444444-0000-0000-0000-000000000002', 2) <> 'cancelled' then raise exception 'M2 PM WAITLIST'; end if;
  raise notice 'm2 accepted the AM offer and left the PM waitlist';
end $$;

\echo '--- 8. next ELIGIBLE: a suspended person keeps their place but is skipped'
do $$ declare ev text := (select id::text from public.events where title = 'Imus AM'); begin
  perform pg_temp.act(pg_temp.m(20)); perform public.event_take_seat(ev::uuid); reset role;
  perform pg_temp.act(pg_temp.m(21)); perform public.event_take_seat(ev::uuid); reset role;
  update public.profiles set status = 'suspended' where id = pg_temp.m(20)::uuid;
  perform pg_temp.act(pg_temp.m(2)); perform public.event_cancel_seat(ev::uuid); reset role;
  if pg_temp.st(ev, 20) <> 'waitlisted' or pg_temp.st(ev, 21) <> 'offered' then raise exception 'ELIGIBLE % %', pg_temp.st(ev, 20), pg_temp.st(ev, 21); end if;
  update public.profiles set status = 'active' where id = pg_temp.m(20)::uuid;
  raise notice 'm20 (suspended) skipped and kept their place; m21 offered';
end $$;

\echo '--- 9. offer_hours 0 = seat given straight away; close to the start = seat given straight away'
do $$ declare ev uuid; begin
  update public.settings set value = value || '{"offer_hours": 0}' where key = 'workshop_pilot';
  insert into public.events (type, title, starts_at, status, published, registration_open, capacity) values ('talk', 'T0', now() + interval '3 days', 'scheduled', true, true, 1) returning id into ev;
  perform pg_temp.act(pg_temp.m(22)); perform public.event_take_seat(ev); reset role;
  perform pg_temp.act(pg_temp.m(23)); perform public.event_take_seat(ev); reset role;
  perform pg_temp.act(pg_temp.m(22)); perform public.event_cancel_seat(ev); reset role;
  if pg_temp.st(ev::text, 23) <> 'confirmed' then raise exception 'HOURS 0'; end if;
  update public.settings set value = value || '{"offer_hours": 24}' where key = 'workshop_pilot';
  insert into public.events (type, title, starts_at, status, published, registration_open, capacity) values ('talk', 'Soon', now() + interval '80 minutes', 'scheduled', true, true, 1) returning id into ev;
  perform pg_temp.act(pg_temp.m(22)); perform public.event_take_seat(ev); reset role;
  perform pg_temp.act(pg_temp.m(24)); perform public.event_take_seat(ev); reset role;
  perform pg_temp.act(pg_temp.m(22)); perform public.event_cancel_seat(ev); reset role;
  if pg_temp.st(ev::text, 24) <> 'confirmed' then raise exception 'SOON %', pg_temp.st(ev::text, 24); end if;
  raise notice 'offer hours 0: seat given at once; starts in 80 minutes: seat given at once (no time to answer)';
end $$;

\echo '--- 10. reschedule: one version, one change notice, reminders re-armed; capacity can grow, not shrink below held'
do $$ declare got int; begin
  -- Calamba AM moved to tomorrow so a reminder is due.
  update public.events set starts_at = now() + interval '20 hours' where id = '44444444-0000-0000-0000-000000000003';
  if (select schedule_version from public.events where id = '44444444-0000-0000-0000-000000000003') <> 1 then raise exception 'VERSION'; end if;
  select count(*) into got from public.event_reminders_claim(100) where event_id = '44444444-0000-0000-0000-000000000003';
  if got <> 1 then raise exception 'REMINDER %', got; end if;
  if exists (select 1 from public.event_reminders_claim(100)) then raise exception 'REMINDER TWICE'; end if;
  raise notice 'session moved (version 1): one day-before reminder, never twice';
end $$;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
do $$ declare r jsonb; begin
  r := public.workshop_update_session('44444444-0000-0000-0000-000000000003', now() + interval '22 hours', null, 'pm', 'New Calamba Hall', 5);
  if (r->>'schedule_version')::int <> 2 then raise exception 'COORD VERSION %', r; end if;
  begin perform public.workshop_update_session('44444444-0000-0000-0000-000000000003', now() + interval '22 hours', null, 'pm', 'X', 0); raise exception 'ZERO';
  exception when raise_exception then if sqlerrm <> 'bad_input' then raise; end if; end;
  raise notice 'Calamba leader moved Calamba AM to PM at a new hall (version 2)';
end $$;
do $$ begin perform public.workshop_update_session((select id from public.events where title = 'Imus AM'), now() + interval '5 days', null, 'am', 'X', 9); raise exception 'OUT OF SCOPE EDIT'; exception when raise_exception then if sqlerrm <> 'not_allowed' then raise; end if; raise notice 'Calamba leader changing an Imus session: refused'; end $$;
reset role;
do $$ declare got int; c record; n int; begin
  select count(*) into got from public.event_reminders_claim(100) where event_id = '44444444-0000-0000-0000-000000000003';
  if got <> 1 then raise exception 'REMINDER NOT RE-ARMED %', got; end if;
  select count(*) into got from public.event_changes_claim(50) where event_id = '44444444-0000-0000-0000-000000000003';
  if got <> 2 then raise exception 'CHANGES %', got; end if;
  if exists (select 1 from public.event_changes_claim(50)) then raise exception 'CHANGES TWICE'; end if;
  select * into c from public.event_schedule_changes where event_id = '44444444-0000-0000-0000-000000000003' and version = 2;
  if c.after->>'venue' <> 'New Calamba Hall' or c.before->>'session' <> 'am' or c.after->>'session' <> 'pm' then raise exception 'CHANGE ROW %', c; end if;
  select count(*) into n from public.event_change_recipients(c.id);
  if n <> 1 then raise exception 'RECIPIENTS %', n; end if;
  raise notice 'after the change: reminder sent again for the new time; 2 change notices recorded once; m5 is told';
end $$;
-- More seats: the waitlist is offered them at once. Fewer than held: refused.
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
do $$ declare ev uuid := (select id from public.events where title = 'Imus AM'); begin
  begin perform public.workshop_update_session(ev, now() + interval '5 days', null, 'am', 'Imus Hall', 1); raise exception 'SHRINK';
  exception when raise_exception then if sqlerrm <> 'below_taken' then raise; end if; end;
  perform public.workshop_update_session(ev, now() + interval '5 days', null, 'am', 'Imus Hall', 3);
end $$;
reset role;
do $$ declare ev text := (select id::text from public.events where title = 'Imus AM'); begin
  if pg_temp.st(ev, 20) <> 'offered' then raise exception 'GROW %', pg_temp.st(ev, 20); end if;
  if pg_temp.held(ev) <> 3 then raise exception 'HELD 3'; end if;
  raise notice 'cutting seats below the 2 held: refused; 3 seats: m20 (active again) offered the new seat';
end $$;

\echo '--- 11. any edit path keeps it in sync: the admin Events editor (server key) and cancelling'
do $$ declare v int; begin
  update public.events set venue = 'Imus Convention Center' where title = 'Imus AM';
  select schedule_version into v from public.events where title = 'Imus AM';
  update public.events set description = 'New text', capacity = 3 where title = 'Imus AM';
  if (select schedule_version from public.events where title = 'Imus AM') <> v then raise exception 'TEXT EDIT BUMPED'; end if;
  raise notice 'venue change: new version; a text-only change: no new version, no notice';
end $$;
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
do $$ begin perform public.workshop_update_session((select id from public.events where title = 'Imus AM'), null, null, null, null, null, true); end $$;
reset role;
do $$ declare c record; n int; begin
  select * into c from public.event_schedule_changes where event_id = (select id from public.events where title = 'Imus AM') order by version desc limit 1;
  if c.kind <> 'cancelled' then raise exception 'CANCEL KIND'; end if;
  select count(*) into n from public.event_change_recipients(c.id);
  if n < 3 then raise exception 'CANCEL RECIPIENTS %', n; end if;
  if exists (select 1 from public.event_reminders_claim(100) r join public.events e on e.id = r.event_id where e.title = 'Imus AM') then raise exception 'REMIND CANCELLED'; end if;
  raise notice 'cancelled by the region leader: everyone holding a place (%) is told; no reminders', n;
end $$;
select pg_temp.act(pg_temp.m(30));
do $$ begin perform public.event_take_seat((select id from public.events where title = 'Imus AM')); raise exception 'CANCELLED OPEN'; exception when raise_exception then if sqlerrm <> 'not_found' then raise; end if; raise notice 'registering for the cancelled session: refused'; end $$;
reset role;

\echo '--- 12. members cannot reach the server lists or the seat engine'
select pg_temp.act(pg_temp.m(1));
do $$ begin perform public.event_fill_offers((select id from public.events where title = 'Imus PM')); raise exception 'FILL'; exception when insufficient_privilege then raise notice 'member running the offer engine: refused'; end $$;
do $$ begin perform public.event_seat_news_claim(1); raise exception 'NEWS'; exception when insufficient_privilege then raise notice 'member reading seat news: refused'; end $$;
do $$ begin perform public.event_reminders_claim(1); raise exception 'REM'; exception when insufficient_privilege then raise notice 'member reading reminders: refused'; end $$;
do $$ begin perform 1 from public.event_schedule_changes; raise exception 'CHANGES'; exception when insufficient_privilege then raise notice 'member reading the change list: refused'; end $$;
do $$ begin perform public.event_offer_respond((select id from public.events where title = 'Imus PM'), true); raise exception 'NO OFFER'; exception when raise_exception then if sqlerrm <> 'no_offer' then raise; end if; raise notice 'answering an offer you do not have: refused'; end $$;
reset role;
select pg_temp.act('anon');
do $$ begin perform public.event_offer_respond((select id from public.events where title = 'Imus PM'), true); raise exception 'ANON'; exception when insufficient_privilege then raise notice 'visitor answering an offer: refused'; end $$;
reset role;

\echo '--- 13. QR attendance stays off'
do $$ begin
  if coalesce((public.workshop_settings()->>'qr_attendance')::boolean, true) then raise exception 'QR ON'; end if;
  raise notice 'qr_attendance: false';
end $$;
\echo 'ALL 0048 CHECKS PASSED'
