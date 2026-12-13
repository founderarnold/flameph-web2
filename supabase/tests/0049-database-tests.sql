\set ON_ERROR_STOP 1
-- Sponsor an Event (0049) database tests. Run on a LOCAL copy built from migrations 0001-0049, never on the live
-- database. Every line that expects a refusal stops the run if the refusal does not come.
-- People: m01-m06 verified members (m01 and m02 own businesses, m03 owns a business that is not public); U email not
-- confirmed (owns a business); L chapter leader of Cavite; L2 chapter leader of Calamba; A admin.
-- Cities: Imus 0402109000 (Cavite), Calamba 0403405000 (Laguna), City of Manila 1380600000 (NCR), Alburquerque 0701201000
-- (Bohol, outside the pilot).

insert into auth.users (id, email, email_confirmed_at)
select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@x.test', now() from generate_series(1, 6) n;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000b1', 'u@x.test', null),
 ('00000000-0000-0000-0000-0000000000c1', 'l@x.test', now()), ('00000000-0000-0000-0000-0000000000c2', 'l2@x.test', now()),
 ('00000000-0000-0000-0000-0000000000d1', 'a@x.test', now());
update public.profiles set full_name = 'Member ' || right(id::text, 2), email_verified_at = now() where id <> '00000000-0000-0000-0000-0000000000b1';
update public.profiles set email_verified_at = null where id = '00000000-0000-0000-0000-0000000000b1';
insert into public.chapters (id, name, slug, province, published, status) values
 ('11111111-0000-0000-0000-000000000001', 'Cavite', 'cavite', 'Cavite', true, 'forming'),
 ('11111111-0000-0000-0000-000000000002', 'Calamba', 'calamba', 'Laguna', true, 'forming');
update public.chapters set city_code = '0403405000' where id = '11111111-0000-0000-0000-000000000002';
insert into public.roles (user_id, role, chapter_id) values
 ('00000000-0000-0000-0000-0000000000c1', 'chapter_leader', '11111111-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-0000000000c2', 'chapter_leader', '11111111-0000-0000-0000-000000000002');
insert into public.roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d1', 'admin');
insert into public.businesses (id, owner_id, name, slug, city, province, sector, contact_phone, contact_email, photos, logo_url,
  website_url, published, publication_status, lifecycle_status, risk_level) values
 ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cavite Coffee Roaster', 'cavite-coffee', 'Imus', 'Cavite',
  'Food', '09170000001', 'secret1@x.test', array['https://cdn.x.test/coffee.jpg'], 'https://cdn.x.test/coffee-logo.png',
  'https://cavitecoffee.test', true, 'published', 'approved', 'low'),
 ('22222222-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'Laguna Print Shop', 'laguna-print', 'Calamba', 'Laguna',
  'Services', '09170000002', 'secret2@x.test', array['https://cdn.x.test/print.jpg'], null, null, true, 'published', 'approved', 'low'),
 ('22222222-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', 'Draft Bakery', 'draft-bakery', 'Imus', 'Cavite',
  'Food', null, null, '{}', null, null, false, 'unpublished', 'draft', 'needs_review'),
 ('22222222-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', 'Unconfirmed Shop', 'unconfirmed', 'Imus', 'Cavite',
  'Food', null, null, '{}', null, null, false, 'unpublished', 'draft', 'needs_review');
insert into public.events (id, type, title, starts_at, status, published, chapter_id, city_code, program_key, session, capacity) values
 ('33333333-0000-0000-0000-000000000001', 'workshop', 'Imus workshop', now() + interval '20 days', 'scheduled', true,
  '11111111-0000-0000-0000-000000000001', '0402109000', 'sugpuin-ai', 'am', 40),
 ('33333333-0000-0000-0000-000000000002', 'workshop', 'Calamba workshop', now() + interval '20 days', 'scheduled', true,
  '11111111-0000-0000-0000-000000000002', '0403405000', 'sugpuin-ai', 'pm', 40),
 ('33333333-0000-0000-0000-000000000003', 'talk', 'Past talk', now() - interval '2 days', 'completed', true, null, null, null, null, null);

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case who when 'anon' then '' else who end, false);
  execute case who when 'anon' then 'set role anon' when 'service' then 'set role service_role' else 'set role authenticated' end;
end $$;
create or replace function pg_temp.m(n int) returns text language sql as $$ select '00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0') $$;
-- Run a statement that must be refused with this message (or this error class when the message starts with '!').
create or replace function pg_temp.refused(stmt text, expected text, what text) returns void language plpgsql as $$
begin
  begin execute stmt; exception
    when insufficient_privilege then if expected = '!privilege' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when check_violation then if expected = '!check' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when unique_violation then if expected = '!unique' then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: %', what, sqlerrm;
    when others then if sqlerrm = expected then raise notice 'refused as expected: %', what; return; end if; raise exception 'WRONG REFUSAL for %: % (wanted %)', what, sqlerrm, expected;
  end;
  raise exception 'NOT REFUSED: %', what;
end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

\echo '--- 1. everything is off by default, and the database enforces it'
select pg_temp.ok((select value->>'sponsor_onboarding' from public.settings where key = 'sponsor_pilot') = 'false', 'sponsor_pilot row exists, switches off');
reset role;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role, anon;
-- A third event in Imus with a kiosk that has power, and some verified interest + one confirmed seat for the counts.
insert into public.events (id, type, title, starts_at, status, published, chapter_id, city_code, program_key, session, capacity, venue, city, province) values
 ('33333333-0000-0000-0000-000000000004', 'expo', 'Imus market day', now() + interval '30 days', 'scheduled', true,
  '11111111-0000-0000-0000-000000000001', '0402109000', null, null, null, 'Imus Plaza', 'Imus', 'Cavite'),
 ('33333333-0000-0000-0000-000000000005', 'workshop', 'Draft workshop', now() + interval '30 days', 'draft', false,
  '11111111-0000-0000-0000-000000000001', '0402109000', 'sugpuin-ai', 'am', 40, 'Hidden', 'Imus', 'Cavite');
insert into public.workshop_interest (user_id, program_key, city_code, session_pref)
select pg_temp.m(n)::uuid, 'sugpuin-ai', '0402109000', 'either' from generate_series(3, 6) n;
insert into public.event_registrations (event_id, user_id, full_name, email, status)
values ('33333333-0000-0000-0000-000000000001', pg_temp.m(5)::uuid, 'Member 05', 'm5@x.test', 'confirmed');

\echo '--- 1. switches off: no event cards, nothing to apply for'
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.sponsor_open_events()) = 0, 'visitor: no event cards while sponsor onboarding is off');
reset role;

\echo '--- 2. event cards: approved (published, scheduled, future) events only; interest and confirmed seats kept separate'
update public.settings set value = jsonb_set(value, '{sponsor_onboarding}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.sponsor_open_events()) = 3, 'visitor sees 3 open events (not the past talk, not the draft)');
select pg_temp.ok((select interested from public.sponsor_open_events() where id = '33333333-0000-0000-0000-000000000001') = 4, 'Imus workshop: 4 verified people interested in Imus');
select pg_temp.ok((select confirmed_seats from public.sponsor_open_events() where id = '33333333-0000-0000-0000-000000000001') = 1, 'Imus workshop: 1 confirmed seat (a separate number)');
select pg_temp.ok((select interested from public.sponsor_open_events() where id = '33333333-0000-0000-0000-000000000004') is null, 'expo has no program, so no interest number');
select pg_temp.ok((select kiosks_free from public.sponsor_open_events() where id = '33333333-0000-0000-0000-000000000001') is null, 'kiosks switch off: kiosk number hidden');
select pg_temp.ok((select count(*) from public.sponsor_open_events('0403405000')) = 1, 'filter by city: Calamba has 1 event');
select pg_temp.refused($$select public.sponsor_mine()$$, '!privilege', 'visitor cannot list applications');
select pg_temp.refused($$select public.sponsor_coordinator_list()$$, '!privilege', 'visitor cannot open the review list');
select pg_temp.refused($$select public.sponsor_area_watchers('0402109000')$$, '!privilege', 'visitor cannot list area sponsors');
reset role;

\echo '--- 3. applying, then each sponsor sees only their own'
select pg_temp.act(pg_temp.m(1));
insert into t select 'app1', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'kiosk_demo', 'both', 'Ana Cruz',
  '33333333-0000-0000-0000-000000000001', null, 'Cold brew for 200', 'Cold brew', 'https://cavitecoffee.test/cold-brew', true, true, false, false, '09170000001', 'ana@x.test');
insert into t select 'area1', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'in_kind', 'Ana', null, '0403405000');
select pg_temp.ok((select count(*) from public.sponsor_mine()) = 2, 'Ana lists her 2 applications');
select pg_temp.ok((select kiosk_label from public.sponsor_mine() where id = (select v from t where k = 'app1')) is null, 'applying holds no kiosk');
select pg_temp.ok((public.sponsor_application_detail((select v from t where k = 'app1'))->'can'->>'withdraw')::boolean, 'Ana may withdraw her own application');
select pg_temp.ok(not (public.sponsor_application_detail((select v from t where k = 'app1'))->'can'->>'review')::boolean, 'Ana cannot review her own application');
reset role;
select pg_temp.act(pg_temp.m(2));
insert into t select 'app2', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'kiosk_demo', 'cash', 'Ben', '33333333-0000-0000-0000-000000000001', null, null, null, null, true, false, false, false);
select pg_temp.ok((select count(*) from public.sponsor_mine()) = 1, 'Ben lists only his own');
select pg_temp.refused($$select public.sponsor_application_detail((select v from t where k = 'app1'))$$, 'not_allowed', 'Ben opens Ana''s application');
reset role;
select pg_temp.act(pg_temp.m(4));
select pg_temp.refused($$select public.sponsor_coordinator_list()$$, 'not_allowed', 'ordinary member opens the review list');
select pg_temp.refused($$select public.sponsor_kiosk_events()$$, 'not_allowed', 'ordinary member opens kiosk events');
select pg_temp.refused($$select public.event_kiosk_list('33333333-0000-0000-0000-000000000001')$$, 'not_allowed', 'ordinary member lists kiosks');
reset role;

\echo '--- 4. coordinator scope: chapter leaders see their own cities; admins everything'
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ok((select count(*) from public.sponsor_coordinator_list()) = 2, 'Cavite leader: the 2 Imus applications (not the Calamba area request)');
select pg_temp.ok((public.sponsor_application_detail((select v from t where k = 'app1'))->'application'->>'contact_phone') = '09170000001', 'Cavite leader sees the contact for review');
select pg_temp.refused($$select public.sponsor_application_detail((select v from t where k = 'area1'))$$, 'not_allowed', 'Cavite leader opens a Calamba request');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.sponsor_coordinator_list()) = 1, 'Calamba leader: only the Calamba area request');
select pg_temp.refused($$select public.event_kiosk_list('33333333-0000-0000-0000-000000000001')$$, 'not_allowed', 'Calamba leader lists Imus kiosks');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select count(*) from public.sponsor_coordinator_list()) = 3, 'admin sees all 3');
reset role;

\echo '--- 5. kiosks: venue-approved booths only, given on confirmation, never on application'
update public.settings set value = jsonb_set(value, '{kiosks}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
insert into t select 'k1', public.event_kiosk_add('33333333-0000-0000-0000-000000000001', 'Booth 1', true, true, false, false, 'https://maps.x.test/b1');
insert into t select 'k2', public.event_kiosk_add('33333333-0000-0000-0000-000000000001', 'Booth 2', false, true);
insert into t select 'k10', public.event_kiosk_add('33333333-0000-0000-0000-000000000001', 'Booth 10', true, true);
select pg_temp.ok((select count(*) from public.sponsor_kiosk_events()) = 2, 'Cavite leader: the 2 open Imus events (not the draft) for kiosks');
select pg_temp.ok((select string_agg(label, ',') from public.event_kiosk_list('33333333-0000-0000-0000-000000000001')) = 'Booth 1,Booth 2,Booth 10', 'booths listed in natural order (Booth 10 last)');
select public.event_kiosk_remove((select v from t where k = 'k2'));
select pg_temp.ok((select count(*) from public.event_kiosk_list('33333333-0000-0000-0000-000000000001')) = 2, 'free booth removed');
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select kiosks_free from public.sponsor_open_events() where id = '33333333-0000-0000-0000-000000000001') = 2, 'visitor sees 2 free venue-approved booths');
reset role;

\echo '--- 6. lifecycle: Applied -> Under review -> Offer sent -> (accepted) -> Confirmed -> Delivered'
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select public.sponsor_set_status((select v from t where k = 'app1'), 'under_review');
select pg_temp.refused($$select public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels', null, null)$$, 'bad_input', 'offer with neither cash nor in-kind');
select pg_temp.refused($$select public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels', 100000, null, '[1,2]')$$, 'bad_input', 'deliverables must be a list of items');
select pg_temp.refused($$select public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels', 100000, null, '[]', true, now() - interval '1 hour')$$, 'bad_date', 'offer that already ended');
insert into t select 'o1', public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels',
  200000, '200 cups cold brew', '[{"channel":"event_meet_sponsors","what":"Card on the event page","starts":"2027-01-01","ends":"2027-01-31"}]', true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = 'area1'), 'under_review');
select pg_temp.refused($$select public.sponsor_send_offer((select v from t where k = 'area1'), 'community', 'Moved once', 'Refund if cancelled', 50000, null, '[]', true)$$, 'kiosk_needs_event', 'kiosk offered for an area request (no event yet)');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.ok((public.sponsor_application_detail((select v from t where k = 'app1'))->'can'->>'answer')::boolean, 'Ana can answer the offer');
select pg_temp.refused($$select public.sponsor_answer_offer((select v from t where k = 'o1'), 'changed', true)$$, 'offer_changed', 'accepting terms other than the ones sent');
select public.sponsor_answer_offer((select v from t where k = 'o1'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o1')), true);
select pg_temp.ok((select offer_state from public.sponsor_mine() where id = (select v from t where k = 'app1')) = 'accepted', 'Ana sees: offer accepted, waiting for final approval');
reset role;
-- The coordinator changes the offer after Ana accepted: the accepted v1 is closed, so v1 can no longer be confirmed.
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
insert into t select 'o2', public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels',
  250000, '200 cups cold brew', '[{"channel":"event_meet_sponsors","what":"Card on the event page","starts":"2027-01-01","ends":"2027-01-31"}]', true);
select pg_temp.refused($$select public.sponsor_confirm((select v from t where k = 'app1'))$$, 'not_allowed', 'chapter leader gives final approval');
reset role;
select pg_temp.ok((select withdrawn_at is not null from public.sponsor_offers where id = (select v from t where k = 'o1')), 'accepted v1 closed by the new v2');
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.sponsor_confirm((select v from t where k = 'app1'))$$, 'offer_not_accepted', 'admin cannot confirm on the old accepted v1');
reset role;
select pg_temp.act(pg_temp.m(1));
select public.sponsor_answer_offer((select v from t where k = 'o2'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o2')), true);
reset role;
select pg_temp.act(pg_temp.m(2));
select pg_temp.refused($$select public.sponsor_answer_offer((select v from t where k = 'o2'), 'x', false)$$, 'not_allowed', 'Ben answers Ana''s offer');
reset role;

\echo '--- 7. final approval gives a kiosk atomically; two sponsors cannot get the same booth'
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select public.sponsor_set_status((select v from t where k = 'app2'), 'under_review');
insert into t select 'o3', public.sponsor_send_offer((select v from t where k = 'app2'), 'kiosk_demo', 'Moved once', 'No refund within 3 days', 100000, null, '[]', true);
reset role;
select pg_temp.act(pg_temp.m(2));
select public.sponsor_answer_offer((select v from t where k = 'o3'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o3')), true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((public.sponsor_application_detail((select v from t where k = 'app1'))->'can'->>'confirm')::boolean, 'admin may give final approval to Ana now');
select pg_temp.ok((public.sponsor_confirm((select v from t where k = 'app1'))->>'kiosk') = 'Booth 1', 'Ana confirmed with Booth 1');
select pg_temp.ok((public.sponsor_confirm((select v from t where k = 'app2'))->>'kiosk') = 'Booth 10', 'Ben confirmed with the next free booth, Booth 10');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.event_kiosk_remove((select v from t where k = 'k1'))$$, 'kiosk_given', 'remove a booth that is already given');
select pg_temp.ok((select business_name from public.event_kiosk_list('33333333-0000-0000-0000-000000000001') where label = 'Booth 1') = 'Cavite Coffee Roaster', 'coordinator sees who has Booth 1');
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select kiosks_free from public.sponsor_open_events() where id = '33333333-0000-0000-0000-000000000001') = 0, 'no free booth left for visitors to see');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.ok((select kiosk_label from public.sponsor_mine() where id = (select v from t where k = 'app1')) = 'Booth 1', 'Ana sees her booth');
select pg_temp.ok((public.sponsor_application_detail((select v from t where k = 'app1'))->>'kiosk') is not null, 'Ana''s detail shows the booth');
select pg_temp.ok(jsonb_array_length(public.sponsor_application_detail((select v from t where k = 'app1'))->'history') >= 5, 'Ana sees the whole status history');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.sponsor_set_status((select v from t where k = 'app1'), 'cancelled')$$, 'bad_status', 'chapter leader cancels a confirmed sponsor (admins only)');
select public.sponsor_set_status((select v from t where k = 'app1'), 'delivered', 'Booth ran all day');
reset role;
select pg_temp.ok((select status from public.sponsor_applications where id = (select v from t where k = 'app1')) = 'delivered', 'Ana: Delivered');

\echo '--- 8. what the sponsor accepted can never be edited, even directly in the database'
select pg_temp.refused($$update public.sponsor_offers set cash_centavos = 1 where id = (select v from t where k = 'o2')$$, 'offer_frozen', 'change the amount of an accepted offer');
select pg_temp.refused($$update public.sponsor_offers set accepted_at = now() where id = (select v from t where k = 'o2')$$, 'offer_frozen', 'change the time it was accepted');
select pg_temp.refused($$update public.sponsor_offers set reschedule_terms = 'none' where id = (select v from t where k = 'o1')$$, 'offer_frozen', 'change the terms of an old version');

\echo '--- 9. events that were cancelled cannot be confirmed; area sponsors are found for the "event opened" notice'
insert into public.businesses (id, owner_id, name, slug, city, province, sector, published, publication_status, lifecycle_status, risk_level) values
 ('22222222-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000006', 'Imus Snacks', 'imus-snacks', 'Imus', 'Cavite', 'Food', true, 'published', 'approved', 'low');
select pg_temp.act(pg_temp.m(6));
insert into t select 'app6', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000006', 'community', 'cash', 'Cora', '33333333-0000-0000-0000-000000000004');
insert into t select 'area6', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000006', 'community', 'cash', 'Cora', null, '0403405000');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = 'app6'), 'under_review');
insert into t select 'o6', public.sponsor_send_offer((select v from t where k = 'app6'), 'community', 'Moved once', 'Refund if cancelled', 50000);
reset role;
select pg_temp.act(pg_temp.m(6));
select public.sponsor_answer_offer((select v from t where k = 'o6'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o6')), true);
select public.sponsor_withdraw((select v from t where k = 'area6'));
reset role;
update public.events set status = 'cancelled' where id = '33333333-0000-0000-0000-000000000004';
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.sponsor_confirm((select v from t where k = 'app6'))$$, 'event_closed', 'confirm a sponsor of a cancelled event');
select public.sponsor_set_status((select v from t where k = 'app6'), 'cancelled', 'Event cancelled by the venue');
reset role;
select pg_temp.act('service');
select pg_temp.ok((select count(*) from public.sponsor_area_watchers('0403405000')) = 1, 'server finds 1 open area request in Calamba (Cora withdrew hers)');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.sponsor_area_watchers('0403405000')$$, '!privilege', 'members cannot list area sponsors');
reset role;

\echo '--- 10. no contacts or names in anything visitors can call'
select pg_temp.ok(not exists (select 1 from information_schema.routines r join information_schema.parameters p on p.specific_name = r.specific_name
  where r.routine_name = 'sponsor_open_events' and p.parameter_mode = 'OUT' and p.parameter_name ~ '(contact|email|phone|name|applicant|business)'), 'event cards carry no contact or name fields');
select pg_temp.ok((select count(*) from public.sponsor_applications) = 5, 'all applications kept (nothing deleted)');
select pg_temp.ok((select count(*) from public.sponsor_status_history) >= 15, 'status history kept');
\echo 'ALL 0049 TESTS PASSED'
