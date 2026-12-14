\set ON_ERROR_STOP 1
-- Ad placements (0051) database tests. Run on a LOCAL copy built from migrations 0001-0051, never on the live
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
  perform set_config('request.jwt.claim.sub', case when who in ('anon', 'service') then '' else who end, false);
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

-- Pictures and products the way the live site stores them: file paths in the public "media" bucket, not addresses.
update public.businesses set logo_url = 'u1/logo.png', cover_url = 'u1/cover.jpg', photos = array['u1/p1.jpg', 'u1/p2.jpg']
where id = '22222222-0000-0000-0000-000000000001';
insert into public.business_products (id, business_id, owner_id, name, photo_path, link_url) values
 ('44444444-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', pg_temp.m(1)::uuid, 'Cold brew 1L', 'u1/cold.jpg', 'https://cavitecoffee.test/cold-brew'),
 ('44444444-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', pg_temp.m(2)::uuid, 'Tarpaulin', null, null);
insert into public.member_minisites (site_id, owner_id, slug, name, category, published) values
 ('55555555-0000-0000-0000-000000000001', pg_temp.m(1)::uuid, 'cavite-coffee', 'Cavite Coffee Online', 'Food', true),
 ('55555555-0000-0000-0000-000000000002', pg_temp.m(1)::uuid, 'coffee-draft', 'Coffee draft site', 'Food', false);
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role, anon;
create temp table j (k text primary key, v jsonb);
grant all on j to authenticated, service_role, anon;
-- A paid ad for Ana's coffee roaster, shown on the City of Imus chapter / city page.
insert into j values ('paid', jsonb_build_object('business_id', '22222222-0000-0000-0000-000000000001', 'kind', 'paid_ad', 'package', 'ad_local',
  'source_kind', 'listing', 'image_path', 'u1/p1.jpg', 'image_alt', 'A glass of cold brew coffee', 'headline', 'Try our cold brew',
  'body', 'Roasted in Imus every week.', 'cta', 'View products', 'destination_url', 'https://www.flameph.org/members/cavite-coffee#products',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'chapter_locality', 'city_code', '0402109000'))));

-- A fourth public business (Bulacan Bags, m04) for the sponsor credit checks.
insert into public.businesses (id, owner_id, name, slug, city, province, sector, contact_phone, contact_email, photos, logo_url,
  published, publication_status, lifecycle_status, risk_level) values
 ('22222222-0000-0000-0000-000000000004', pg_temp.m(4)::uuid, 'Bulacan Bags', 'bulacan-bags', 'Malolos', 'Bulacan', 'Retail',
  '09170000004', 'secret4@x.test', array['u4/bag.jpg'], null, true, 'published', 'approved', 'low');
insert into public.event_kiosks (id, event_id, label, venue_approved, map_url) values
 ('66666666-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000001', 'Booth 3', true, 'https://maps.x.test/booth3');
update public.settings set value = value || '{"campaigns": true, "sponsor_onboarding": true, "kiosks": true}' where key = 'sponsor_pilot';
create or replace function pg_temp.today(plus int default 0) returns text language sql as $$
  select to_char((now() at time zone 'Asia/Manila')::date + plus, 'YYYY-MM-DD') $$;

\echo '--- 1. confirmed sponsors of the Imus workshop (featured with a kiosk, community, one not yet confirmed, one whose offer has no event page)'
-- Ana (featured, kiosk), Ben (community), Ces m04 (community, offer names only Facebook), Dan m05 has no public listing so
-- Ces applies a second time for the Calamba event and stays at "offer sent".
select pg_temp.act(pg_temp.m(1));
insert into t select 'appA', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'featured', 'cash', 'Ana Cruz', '33333333-0000-0000-0000-000000000001');
reset role;
select pg_temp.act(pg_temp.m(2));
insert into t select 'appB', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'community', 'in_kind', 'Ben Reyes', '33333333-0000-0000-0000-000000000001');
reset role;
select pg_temp.act(pg_temp.m(4));
insert into t select 'appC', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000004', 'community', 'cash', 'Ces Lim', '33333333-0000-0000-0000-000000000001');
insert into t select 'appD', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000004', 'community', 'cash', 'Ces Lim', '33333333-0000-0000-0000-000000000002');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = k2), 'under_review') from (values ('appA'), ('appB'), ('appC'), ('appD')) x(k2);
insert into t select 'oA', public.sponsor_send_offer((select v from t where k = 'appA'), 'featured', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels',
  500000, null, jsonb_build_array(
    jsonb_build_object('channel', 'event_meet_sponsors', 'what', 'Card and name on the event page', 'starts', pg_temp.today(), 'ends', pg_temp.today(30)),
    jsonb_build_object('channel', 'home_sponsor_spotlight', 'what', 'Homepage spotlight'),
    jsonb_build_object('channel', 'chapter_locality', 'what', 'City pages')), true);
insert into t select 'oB', public.sponsor_send_offer((select v from t where k = 'appB'), 'community', 'Moved once', 'No refund needed (in kind)',
  null, '200 printed flyers', jsonb_build_array(
    jsonb_build_object('channel', 'event_meet_sponsors', 'what', 'Name on the event page'),
    jsonb_build_object('channel', 'chapter_locality', 'what', 'City pages')));
insert into t select 'oC', public.sponsor_send_offer((select v from t where k = 'appC'), 'community', 'Moved once', 'Refund if cancelled',
  100000, null, jsonb_build_array(jsonb_build_object('channel', 'facebook', 'what', '1 thank-you post')));
insert into t select 'oD', public.sponsor_send_offer((select v from t where k = 'appD'), 'community', 'Moved once', 'Refund if cancelled',
  100000, null, jsonb_build_array(jsonb_build_object('channel', 'event_meet_sponsors', 'what', 'Name on the event page')));
reset role;
select pg_temp.act(pg_temp.m(1));
select public.sponsor_answer_offer((select v from t where k = 'oA'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'oA')), true);
reset role;
select pg_temp.act(pg_temp.m(2));
select public.sponsor_answer_offer((select v from t where k = 'oB'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'oB')), true);
reset role;
select pg_temp.act(pg_temp.m(4));
select public.sponsor_answer_offer((select v from t where k = 'oC'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'oC')), true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_confirm((select v from t where k = 'appA'));
select public.sponsor_confirm((select v from t where k = 'appB'));
select public.sponsor_confirm((select v from t where k = 'appC'));
reset role;
select pg_temp.ok((select application_id from public.event_kiosks where id = '66666666-0000-0000-0000-000000000001') = (select v from t where k = 'appA'), 'Ana got Booth 3 at confirmation');

\echo '--- 2. standard credit on the event page: switch, event, offer, public listing'
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001')) = 0, 'event page placement off: no credit shown');
reset role;
update public.settings set value = jsonb_set(value, '{placements,event_meet_sponsors}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001')) = 2, 'Imus event: Ana and Ben credited (no cards needed)');
select pg_temp.ok((select string_agg(business_name || ':' || tier, ',') from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001'))
  = 'Cavite Coffee Roaster:featured,Laguna Print Shop:community', 'Featured first, then Community');
select pg_temp.ok((select kiosk_label = 'Booth 3' and kiosk_map_url = 'https://maps.x.test/booth3' and business_slug = 'cavite-coffee'
  from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001') where tier = 'featured'), 'Ana''s credit shows Booth 3, its map and her page');
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001') where business_name = 'Bulacan Bags') = 0,
  'Ces is confirmed but her offer does not name the event page: not credited there');
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000002')) = 0, 'Calamba event: Ces is only at "offer sent": not credited');
select pg_temp.ok(not exists (select 1 from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001') x
  where x::text like '%secret%' or x::text like '%0917%' or x::text like '%Cruz%' or x::text like '%Reyes%'), 'no contact details or contact names');
select pg_temp.refused($$select * from public.sponsor_applications$$, '!privilege', 'visitor still cannot read applications');
reset role;
update public.businesses set published = false, publication_status = 'unpublished' where id = '22222222-0000-0000-0000-000000000002';
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001')) = 1, 'Ben''s listing unpublished: his credit disappears');
update public.businesses set published = true, publication_status = 'published' where id = '22222222-0000-0000-0000-000000000002';
update public.events set published = false where id = '33333333-0000-0000-0000-000000000001';
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001')) = 0, 'event unpublished: no credits');
update public.events set published = true where id = '33333333-0000-0000-0000-000000000001';
-- Offer dates: Ana's event-page credit runs today to +30. Pretend the window has not started yet (test only: offers are
-- frozen after sending, so the freeze is lifted for these two lines).
alter table public.sponsor_offers disable trigger sponsor_offers_freeze;
update public.sponsor_offers set deliverables = jsonb_set(deliverables, '{0,starts}', to_jsonb(pg_temp.today(1))) where id = (select v from t where k = 'oA');
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001') where tier = 'featured') = 0, 'before the offer''s start date: not credited yet');
update public.sponsor_offers set deliverables = jsonb_set(deliverables, '{0,starts}', to_jsonb(pg_temp.today())) where id = (select v from t where k = 'oA');
alter table public.sponsor_offers enable trigger sponsor_offers_freeze;

\echo '--- 3. a Community Sponsor with Meet the Sponsors plus 3 city pages is no longer "too many areas"'
insert into j values ('ben', jsonb_build_object('business_id', '22222222-0000-0000-0000-000000000002', 'kind', 'workshop_sponsor',
  'application_id', (select v from t where k = 'appB'), 'source_kind', 'listing', 'image_path', 'https://cdn.x.test/print.jpg',
  'image_alt', 'Stacks of printed flyers', 'headline', 'Free flyers for workshop participants', 'cta', 'Visit our page',
  'destination_url', 'https://www.flameph.org/members/laguna-print',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'event_meet_sponsors'),
    jsonb_build_object('placement', 'chapter_locality', 'city_code', '0402109000'),
    jsonb_build_object('placement', 'chapter_locality', 'city_code', '0403405000'),
    jsonb_build_object('placement', 'chapter_locality', 'city_code', '1380600000'))));
select pg_temp.act(pg_temp.m(2));
insert into t select 'benCard', public.campaign_save(gen_random_uuid(), (select v from j where k = 'ben'));
select public.campaign_submit((select v from t where k = 'benCard'));
select pg_temp.ok((select status from public.ad_campaigns where id = (select v from t where k = 'benCard')) = 'submitted', 'event page + 3 cities: sent for review');
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'ben') || jsonb_build_object('placements',
  (select v from j where k = 'ben')->'placements' || jsonb_build_array(jsonb_build_object('placement', 'chapter_locality', 'province_code', '0402100000'))),
  (select v from t where k = 'benCard'));
select pg_temp.refused($$select public.campaign_submit((select v from t where k = 'benCard'))$$, 'too_many_areas', 'a 4th area is still too many for Community');
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'ben'), (select v from t where k = 'benCard'));
select public.campaign_submit((select v from t where k = 'benCard'));
reset role;

\echo '--- 4. Ana''s featured card: event page (pinned), homepage spotlight even with a city chosen, city page'
insert into j values ('ana', jsonb_build_object('business_id', '22222222-0000-0000-0000-000000000001', 'kind', 'workshop_sponsor',
  'application_id', (select v from t where k = 'appA'), 'source_kind', 'product', 'source_ref', '44444444-0000-0000-0000-000000000001',
  'image_path', 'u1/cold.jpg', 'image_alt', 'A bottle of cold brew coffee on ice', 'headline', 'Try our cold brew at Booth 3', 'cta', 'View products',
  'destination_url', 'https://cavitecoffee.test/cold-brew', 'starts_at', now(), 'ends_at', now() + interval '20 days',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'event_meet_sponsors'),
    jsonb_build_object('placement', 'home_sponsor_spotlight', 'city_code', '0402109000'),
    jsonb_build_object('placement', 'chapter_locality', 'city_code', '0402109000'))));
select pg_temp.act(pg_temp.m(1));
insert into t select 'anaCard', public.campaign_save(gen_random_uuid(), (select v from j where k = 'ana'));
select public.campaign_submit((select v from t where k = 'anaCard'));
reset role;
-- Ana's paid ads: one for Cavite province, one for all of CALABARZON, one for the City of Imus.
insert into j values ('adP', jsonb_build_object('business_id', '22222222-0000-0000-0000-000000000001', 'kind', 'paid_ad', 'package', 'ad_events',
  'source_kind', 'listing', 'image_path', 'u1/p1.jpg', 'headline', 'Cavite-wide delivery', 'cta', 'Order now',
  'destination_url', 'https://www.flameph.org/members/cavite-coffee',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'chapter_locality', 'province_code', '0402100000'))));
select pg_temp.act(pg_temp.m(1));
insert into t select 'adP', public.campaign_save(gen_random_uuid(), (select v from j where k = 'adP'));
insert into t select 'adR', public.campaign_save(gen_random_uuid(), (select v from j where k = 'adP') || jsonb_build_object('headline', 'Coffee for all of CALABARZON',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'chapter_locality', 'region_code', '0400000000'))));
insert into t select 'adC', public.campaign_save(gen_random_uuid(), (select v from j where k = 'adP') || jsonb_build_object('headline', 'Imus cafe open daily',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'chapter_locality', 'city_code', '0402109000'))));
select public.campaign_submit((select v from t where k = k2)) from (values ('adP'), ('adR'), ('adC')) x(k2);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.campaign_review((select v from t where k = 'anaCard'), 'approve', null, null, 5, 'pinned');
select public.campaign_review((select v from t where k = 'benCard'), 'approve');
select public.campaign_review((select v from t where k = k2), 'approve') from (values ('adP'), ('adR'), ('adC')) x(k2);
reset role;

select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards_place('home_sponsor_spotlight')) = 0, 'homepage placement off: nothing');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'city', '0402109000', null, null, 6)) = 0, 'city page placement off: nothing');
reset role;
update public.settings set value = jsonb_set(jsonb_set(value, '{placements,home_sponsor_spotlight}', 'true'), '{placements,chapter_locality}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select label = 'Workshop Sponsor' and pinned and headline = 'Try our cold brew at Booth 3' and kiosk_label = 'Booth 3'
  from public.campaign_cards_place('event_meet_sponsors', null, null, '33333333-0000-0000-0000-000000000001', null, 6) limit 1), 'event page: Ana''s pinned card first, with Booth 3');
select pg_temp.ok((select count(*) from public.campaign_cards_place('event_meet_sponsors', null, null, '33333333-0000-0000-0000-000000000001', null, 6)) = 2, 'event page: Ana''s and Ben''s cards');
select pg_temp.ok((select count(*) from public.campaign_cards_place('event_meet_sponsors', null, null, '33333333-0000-0000-0000-000000000001', null, 6) where label = 'Advertisement') = 0, 'event page: never an Advertisement');
select pg_temp.ok((select count(*) from public.campaign_cards_place('home_sponsor_spotlight')) = 1, 'homepage: Ana''s spotlight shows (the homepage has no city)');
select pg_temp.ok((select label from public.campaign_cards_place('home_sponsor_spotlight')) = 'Workshop Sponsor', 'homepage spotlight is labelled Workshop Sponsor');
select pg_temp.ok((select count(*) from public.campaign_cards('home_sponsor_spotlight')) = 1, 'campaign_cards() gives the same homepage card');

\echo '--- 5. locality matching: the page''s place must be inside the card''s area'
-- City of Imus page: Ana's sponsor card (Imus), Ben's (Imus), and the Imus, Cavite and CALABARZON ads.
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'city', '0402109000', null, null, 6)) = 5, 'City of Imus page: 5 cards');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000', null, null, 6)) = 5, 'campaign_cards() for Imus: the same 5');
-- Cavite province page: only cards chosen for Cavite or all of CALABARZON.
select pg_temp.ok((select string_agg(headline, ',' order by headline) from public.campaign_cards_place('chapter_locality', 'province', '0402100000', null, null, 6))
  = 'Cavite-wide delivery,Coffee for all of CALABARZON', 'Cavite page: the Cavite and CALABARZON ads only');
select pg_temp.ok((select string_agg(headline, ',') from public.campaign_cards_place('chapter_locality', 'region', '0400000000', null, null, 6))
  = 'Coffee for all of CALABARZON', 'CALABARZON page: the region ad only');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'region', '1300000000', null, null, 6)) = 0, 'NCR page: none of the CALABARZON cards');
select pg_temp.ok((select string_agg(headline, ',') from public.campaign_cards_place('chapter_locality', 'city', '1380600000', null, null, 6))
  = 'Free flyers for workshop participants', 'City of Manila page: only Ben''s card (he chose Manila)');
select pg_temp.ok((select string_agg(headline, ',' order by headline) from public.campaign_cards_place('chapter_locality', 'city', '0403405000', null, null, 6))
  = 'Coffee for all of CALABARZON,Free flyers for workshop participants', 'City of Calamba page: Ben''s card and the CALABARZON ad, not the Imus or Cavite ones');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'city', '9999999999', null, null, 6)) = 0, 'unknown city: nothing (no guessing)');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'county', '0402109000', null, null, 6)) = 0, 'unknown level: nothing');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', null, null, null, null, 6)) = 0, 'no place: nothing');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'city', '0402109000', null, null, 6) where label = 'Workshop Sponsor') = 2
  and (select count(*) from public.campaign_cards_place('chapter_locality', 'city', '0402109000', null, null, 6) where label = 'Advertisement') = 3, 'labels kept: 2 sponsors, 3 ads');
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'city', '0402109000')) = 1, 'default: one card per slot');
select pg_temp.ok(not exists (select 1 from public.campaign_cards_place('chapter_locality', 'city', '0402109000', null, null, 6) x
  where x::text like '%secret%' or x::text like '%0917%'), 'no contact details in any card');
select pg_temp.refused($$select public.ad_campaign_problems((select v from t where k = 'adP'))$$, '!privilege', 'visitor cannot run the checks directly');
reset role;

\echo '--- 6. switches and the end of the sponsorship'
update public.settings set value = jsonb_set(value, '{placements,chapter_locality}', 'false') where key = 'sponsor_pilot';
select pg_temp.ok((select count(*) from public.campaign_cards_place('chapter_locality', 'city', '0402109000', null, null, 6)) = 0, 'city pages switched off again: nothing');
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = 'appA'), 'cancelled', 'Event budget changed');
reset role;
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001')) = 1, 'Ana cancelled: only Ben is credited');
select pg_temp.ok((select count(*) from public.campaign_cards_place('home_sponsor_spotlight')) = 0, 'Ana cancelled: homepage spotlight empty');
update public.settings set value = jsonb_set(value, '{placements,event_meet_sponsors}', 'false') where key = 'sponsor_pilot';
select pg_temp.ok((select count(*) from public.event_sponsor_credits('33333333-0000-0000-0000-000000000001')) = 0
  and (select count(*) from public.campaign_cards_place('event_meet_sponsors', null, null, '33333333-0000-0000-0000-000000000001', null, 6)) = 0, 'event page switched off: no credit, no card');

\echo ''
\echo 'ALL 0051 TESTS PASSED'
