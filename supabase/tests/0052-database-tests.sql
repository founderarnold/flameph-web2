\set ON_ERROR_STOP 1
-- Reporting and ecosystem promotion (0052) database tests. Run on a LOCAL copy built from migrations 0001-0052, never
-- on the live database. Every line that expects a refusal stops the run if the refusal does not come.
-- The set-up (people, businesses, events, three confirmed sponsors, approved sponsor cards and ads) is the same as the
-- 0051 tests, except that Ana's accepted offer also names her kiosk, a Facebook post and a Negosyo TV feature, and her
-- card also has a kiosk QR place.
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
    jsonb_build_object('channel', 'chapter_locality', 'what', 'City pages'),
    jsonb_build_object('channel', 'kiosk', 'what', 'Booth with a QR code'),
    jsonb_build_object('channel', 'facebook', 'what', '1 thank-you post with photo', 'starts', pg_temp.today(), 'ends', pg_temp.today(25)),
    jsonb_build_object('channel', 'negosyo_tv', 'what', '30-second feature on Negosyo TV')), true);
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
    jsonb_build_object('placement', 'chapter_locality', 'city_code', '0402109000'),
    jsonb_build_object('placement', 'kiosk_qr'))));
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
-- (set-up ends here; everything below is new for 0052)
create or replace function pg_temp.fp(n int) returns text language sql as $$ select md5('visitor-' || n) || md5('x' || n) $$;
create or replace function pg_temp.vc(card text, pl text) returns int language sql as $$
  select coalesce(sum(views), 0)::int from public.ad_metrics_daily where campaign_id = (select v from t where k = card) and placement = pl $$;
create or replace function pg_temp.cc(card text, pl text) returns int language sql as $$
  select coalesce(sum(clicks), 0)::int from public.ad_metrics_daily where campaign_id = (select v from t where k = card) and placement = pl $$;
create or replace function pg_temp.qc(card text) returns int language sql as $$
  select coalesce(sum(qr_scans), 0)::int from public.ad_metrics_daily where campaign_id = (select v from t where k = card) and placement = 'kiosk_qr' $$;

\echo '--- 8a. counting: only what can really be seen, once per person, card, place, kind and day'
select pg_temp.act('anon');
select pg_temp.refused($$select public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', 'aaaaaaaaaaaaaaaaaaaa')$$, '!privilege', 'a visitor cannot count anything directly');
select pg_temp.refused($$select * from public.ad_metrics_daily$$, '!privilege', 'a visitor cannot read the numbers');
select pg_temp.refused($$select * from public.ad_metric_seen$$, '!privilege', 'a visitor cannot read the duplicate guard');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', 'aaaaaaaaaaaaaaaaaaaa')$$, '!privilege', 'a member (even the owner) cannot count directly');
reset role;
select pg_temp.act('service');
-- Every placement switch is still off here: nothing counts.
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', pg_temp.fp(1)), 'place switched off: not counted');
reset role;
update public.settings set value = jsonb_set(jsonb_set(jsonb_set(value, '{placements,home_sponsor_spotlight}', 'true'), '{placements,chapter_locality}', 'true'),
  '{placements,event_meet_sponsors}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('service');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', pg_temp.fp(2)), 'place on: first view counts');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', pg_temp.fp(2)), 'same person again the same day: not counted');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', pg_temp.fp(3)), 'another person: counts');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'click', pg_temp.fp(4)), 'a click counts');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'home_sponsor_spotlight', 'view', pg_temp.fp(5)), 'a place the card does not have: not counted');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'kiosk_qr', 'view', pg_temp.fp(6)), 'a "view" of a kiosk QR: not counted');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'qr_scan', pg_temp.fp(7)), 'a "scan" of a page: not counted');
select pg_temp.ok(not public.ad_metric_record(gen_random_uuid(), 'chapter_locality', 'view', pg_temp.fp(8)), 'an unknown card: not counted');
select pg_temp.refused($$select public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'like', 'bbbbbbbbbbbbbbbbbbbb')$$, 'bad_input', 'unknown kind refused');
select pg_temp.refused($$select public.ad_metric_record((select v from t where k = 'adC'), 'sidebar', 'view', 'bbbbbbbbbbbbbbbbbbbb')$$, 'bad_input', 'unknown place refused');
select pg_temp.refused($$select public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', 'short')$$, 'bad_input', 'a too-short guard code is refused');
-- Event page: Ana's sponsor card.
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'anaCard'), 'event_meet_sponsors', 'view', pg_temp.fp(9)), 'event page view counts');
reset role;
select pg_temp.ok(pg_temp.vc('adC', 'chapter_locality') = 2 and pg_temp.cc('adC', 'chapter_locality') = 1, 'Imus ad: 2 views and 1 click (duplicates and wrong places left out)');
select pg_temp.ok((select count(*) from public.ad_metrics_daily where campaign_id = (select v from t where k = 'adC')) = 1, 'one row per card, place and day');
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_name in ('ad_metrics_daily', 'ad_metric_seen')
  and column_name ~ '(ip|user|agent|email|phone|name|device|session)'), 'the number tables have no person, address or device column');
-- Paused and out-of-date cards stop counting.
update public.ad_campaigns set status = 'paused' where id = (select v from t where k = 'adC');
select pg_temp.act('service');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'chapter_locality', 'view', pg_temp.fp(10)), 'paused card: not counted');
reset role;
update public.ad_campaigns set status = 'approved' where id = (select v from t where k = 'adC');
update public.ad_campaigns set ends_at = now() - interval '1 minute', starts_at = now() - interval '2 days' where id = (select v from t where k = 'adR');
select pg_temp.act('service');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adR'), 'chapter_locality', 'view', pg_temp.fp(11)), 'card past its end: not counted');
reset role;
update public.ad_campaigns set ends_at = null, starts_at = null where id = (select v from t where k = 'adR');

\echo '--- 8b. kiosk QR scans'
select pg_temp.act('service');
select pg_temp.ok((select ok and destination_url = 'https://cavitecoffee.test/cold-brew' from public.ad_kiosk_qr_target((select v from t where k = 'anaCard'))), 'Ana''s QR goes to her card''s own link');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'anaCard'), 'kiosk_qr', 'qr_scan', pg_temp.fp(12)), 'a scan counts');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'anaCard'), 'kiosk_qr', 'qr_scan', pg_temp.fp(12)), 'the same phone again today: not counted');
select pg_temp.ok(not (select ok from public.ad_kiosk_qr_target((select v from t where k = 'adC'))), 'an Advertisement has no kiosk QR');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'adC'), 'kiosk_qr', 'qr_scan', pg_temp.fp(13)), 'a scan for an Advertisement: not counted');
reset role;
select pg_temp.ok(pg_temp.qc('anaCard') = 1, 'Ana: 1 scan');
update public.settings set value = value || '{"kiosks": false}' where key = 'sponsor_pilot';
select pg_temp.act('service');
select pg_temp.ok(not (select ok from public.ad_kiosk_qr_target((select v from t where k = 'anaCard'))) and
  (select business_slug from public.ad_kiosk_qr_target((select v from t where k = 'anaCard'))) = 'cavite-coffee', 'kiosks off: QR falls back to her public page');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'anaCard'), 'kiosk_qr', 'qr_scan', pg_temp.fp(14)), 'kiosks off: scan not counted');
reset role;
update public.settings set value = value || '{"kiosks": true}' where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.refused($$select * from public.ad_kiosk_qr_target(gen_random_uuid())$$, '!privilege', 'a visitor cannot call the QR lookup');
reset role;

\echo '--- 8c. reports: admins see totals; owners only their own and only with the Reports switch'
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select views from public.ad_report_totals(current_date - 30, current_date + 1) where campaign_id = (select v from t where k = 'adC')) = 2, 'admin report: Imus ad 2 views');
select pg_temp.ok((select qr_scans from public.ad_report_totals(current_date - 30, current_date + 1) where campaign_id = (select v from t where k = 'anaCard') and placement = 'kiosk_qr') = 1, 'admin report: Ana 1 scan');
select pg_temp.refused($$select * from public.ad_report_totals(current_date, current_date - 1)$$, 'bad_date', 'reversed dates refused');
select pg_temp.refused($$select * from public.ad_report_totals(current_date - 500, current_date)$$, 'bad_date', 'more than 400 days refused');
select pg_temp.ok((select count(*) from public.ad_campaign_report((select v from t where k = 'adC'))) = 1, 'admin sees the owner report even with Reports off');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select * from public.ad_report_totals(current_date - 30, current_date)$$, 'not_allowed', 'a chapter leader cannot open the admin report');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select * from public.ad_report_totals(current_date - 30, current_date)$$, 'not_allowed', 'a member cannot open the admin report');
select pg_temp.refused($$select * from public.ad_campaign_report((select v from t where k = 'adC'))$$, 'reports_off', 'owner: Reports switch off');
reset role;
update public.settings set value = value || '{"reports": true}' where key = 'sponsor_pilot';
select pg_temp.act(pg_temp.m(1));
select pg_temp.ok((select views from public.ad_campaign_report((select v from t where k = 'adC'))) = 2, 'owner: Reports on, own numbers');
select pg_temp.refused($$select * from public.ad_campaign_report((select v from t where k = 'benCard'))$$, 'not_allowed', 'owner cannot see another member''s numbers');
reset role;

\echo '--- 8d. ecosystem feed: manual, exact card, public fields only, switch'
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_public_feed()) = 0, 'feed switch off and nothing shared: empty');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.ad_feed_approve((select v from t where k = 'anaCard'), true)$$, 'not_allowed', 'the owner cannot share their own card in the feed');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.ad_feed_approve((select v from t where k = 'anaCard'), true)$$, 'not_allowed', 'a chapter leader cannot share in the feed');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.ad_feed_approve((select v from t where k = 'anaCard'), true);
select public.ad_feed_approve((select v from t where k = 'adC'), true);
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_public_feed()) = 0, 'shared, but the feed switch is off: still empty');
reset role;
update public.settings set value = value || '{"public_feed": true}' where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_public_feed()) = 2, 'feed on: the 2 shared cards');
select pg_temp.ok((select label from public.ad_public_feed() where campaign_id = (select v from t where k = 'anaCard')) = 'Workshop Sponsor'
  and (select label from public.ad_public_feed() where campaign_id = (select v from t where k = 'adC')) = 'Advertisement', 'labels kept in the feed');
select pg_temp.ok((select event_title from public.ad_public_feed() where campaign_id = (select v from t where k = 'adC')) is null
  and (select event_title from public.ad_public_feed() where campaign_id = (select v from t where k = 'anaCard')) = 'Imus workshop', 'only the sponsor card names the event; the ad never does');
select pg_temp.ok(not exists (select 1 from public.ad_public_feed() x where x::text ~ '(secret|0917|@x\.test|Cruz|Reyes|Lim)'), 'feed: no contact details, emails or contact names');
select pg_temp.ok((select count(*) from public.ad_public_feed() where campaign_id = (select v from t where k = 'benCard')) = 0, 'a card nobody shared is not in the feed');
reset role;
-- Any change to the card takes it out until it is shared again.
update public.ad_campaigns set headline = 'Imus cafe open every day' where id = (select v from t where k = 'adC');
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_public_feed() where campaign_id = (select v from t where k = 'adC')) = 0, 'card text changed after sharing: out of the feed');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select (s->>'changed_since')::boolean and not (s->>'in_feed')::boolean from public.ad_feed_state((select v from t where k = 'adC')) s), 'admin sees "changed since shared"');
select public.ad_feed_approve((select v from t where k = 'adC'), false);
reset role;
-- A paused card cannot be shared and leaves the feed.
update public.ad_campaigns set status = 'paused' where id = (select v from t where k = 'adP');
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.ad_feed_approve((select v from t where k = 'adP'), true)$$, 'bad_status', 'a paused card cannot be shared');
reset role;
update public.ad_campaigns set status = 'approved' where id = (select v from t where k = 'adP');
update public.businesses set published = false, publication_status = 'unpublished' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_public_feed()) = 0, 'listing unpublished: its cards leave the feed at once');
reset role;
update public.businesses set published = true, publication_status = 'published' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_public_feed()) = 1, 'listing public again: Ana''s card is back');
select pg_temp.refused($$select public.ad_feed_state((select v from t where k = 'anaCard'))$$, '!privilege', 'a visitor cannot read feed state');
reset role;

\echo '--- 8e. editorial checklist: from accepted offers, promised -> scheduled -> delivered, manual approval'
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.promo_sync_offers()$$, 'not_allowed', 'a member cannot bring items in');
select pg_temp.refused($$select * from public.promo_deliverables$$, '!privilege', 'a member cannot read the checklist table');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok(public.promo_sync_offers() = 0, 'Calamba leader: no confirmed sponsors in scope, nothing added');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ok(public.promo_sync_offers() = 9, 'Cavite leader: Ana 6 + Ben 2 + Ces 1 offer items brought in');
select pg_temp.ok(public.promo_sync_offers() = 0, 'pressing again adds nothing (no duplicates)');
select pg_temp.ok((select count(*) from public.promo_list()) = 9 and (select count(*) from public.promo_list('promised')) = 9, 'all 9 start as Promised');
select pg_temp.ok((select window_starts = (now() at time zone 'Asia/Manila')::date and window_ends = (now() at time zone 'Asia/Manila')::date + 25
  from public.promo_list(null, 'facebook') where business_name = 'Cavite Coffee Roaster'), 'the offer''s dates come along');
select pg_temp.ok(not exists (select 1 from public.promo_list() x where x::text ~ '(secret|0917|@x\.test|Cruz|Reyes|Lim)'), 'checklist: no contact details or contact names');
reset role;
insert into t select 'fbA', id from public.promo_deliverables where channel = 'facebook' and business_id = '22222222-0000-0000-0000-000000000001';
insert into t select 'tvA', id from public.promo_deliverables where channel = 'negosyo_tv';
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.promo_list()) = 0, 'Calamba leader sees none of the Imus items');
select pg_temp.refused($$select public.promo_plan((select v from t where k = 'fbA'), 'Juan', current_date)$$, 'not_allowed', 'a leader outside scope cannot plan it');
reset role;
-- Promised -> Scheduled needs owner, date and an admin's approval.
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'fbA'), 'scheduled')$$, 'needs_plan', 'no owner or date yet');
select public.promo_plan((select v from t where k = 'fbA'), 'Mika (social media)', (now() at time zone 'Asia/Manila')::date + 2, 'Use the booth photo');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'fbA'), 'scheduled')$$, 'needs_approval', 'no content approval yet');
select pg_temp.refused($$select public.promo_approve((select v from t where k = 'fbA'))$$, 'not_allowed', 'a chapter leader cannot approve content');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.promo_approve((select v from t where k = 'fbA'));
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select public.promo_set_status((select v from t where k = 'fbA'), 'scheduled');
select pg_temp.ok((select count(*) from public.promo_list('scheduled')) = 1 and (select count(*) from public.promo_list('promised')) = 8, 'promised and scheduled are counted apart');
select pg_temp.refused($$select public.promo_plan((select v from t where k = 'fbA'), '', null)$$, 'bad_input', 'a scheduled item keeps its owner and date');
-- Scheduled -> Delivered needs the evidence link and a date that is not in the future.
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'fbA'), 'delivered', current_date, null)$$, 'needs_evidence', 'no evidence link');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'fbA'), 'delivered', current_date, 'http://fb.test/post')$$, 'needs_evidence', 'evidence must be https');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'fbA'), 'delivered', (now() at time zone 'Asia/Manila')::date + 3, 'https://facebook.com/flameph/posts/1')$$, 'bad_date', 'a delivered date in the future');
select public.promo_set_status((select v from t where k = 'fbA'), 'delivered', (now() at time zone 'Asia/Manila')::date, 'https://facebook.com/flameph/posts/1');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'fbA'), 'promised')$$, 'bad_status', 'delivered is final');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'tvA'), 'cancelled', null, null, 'oops')$$, 'not_allowed', 'a chapter leader cannot cancel');
select pg_temp.ok((select count(*) from public.promo_history((select v from t where k = 'fbA'))) = 5, 'every step is in the history (brought in, plan, approved, scheduled, delivered)');
reset role;
-- The database itself refuses a scheduled or delivered row without its proof (even with the server key).
select pg_temp.refused($$update public.promo_deliverables set status = 'delivered', delivered_on = current_date, evidence_url = null where id = (select v from t where k = 'fbA')$$, '!check', 'delivered without evidence refused by the table');
select pg_temp.refused($$update public.promo_deliverables set content_approved_at = null where id = (select v from t where k = 'fbA')$$, '!check', 'delivered without approval refused by the table');
select pg_temp.refused($$update public.promo_deliverable_history set note = 'x'$$, 'append_only', 'history cannot be changed');
select pg_temp.refused($$delete from public.promo_deliverable_history$$, 'append_only', 'history cannot be deleted');
-- Cancelling: admins, with a reason.
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.promo_set_status((select v from t where k = 'tvA'), 'cancelled')$$, 'needs_reason', 'cancel needs a reason');
select public.promo_set_status((select v from t where k = 'tvA'), 'cancelled', null, null, 'Negosyo TV episode moved to next quarter; offered a second Facebook post instead');
-- Adding by hand: a paid advertiser's item, and an "other" channel needs its name.
select pg_temp.refused($$select public.promo_add(null, (select v from t where k = 'adC'), 'other', null, 'TikTok video')$$, '!check', 'Other needs the channel name');
insert into t select 'tt', public.promo_add(null, (select v from t where k = 'adC'), 'other', 'FLAME PH TikTok', '1 TikTok video');
select pg_temp.refused($$select public.promo_add((select v from t where k = 'appD'), null, 'facebook', null, '1 post')$$, 'bad_status', 'not for a sponsor who is not confirmed');
select pg_temp.refused($$select public.promo_add((select v from t where k = 'appA'), (select v from t where k = 'adC'), 'facebook', null, '1 post')$$, 'bad_input', 'one target only');
select pg_temp.refused($$select public.promo_add((select v from t where k = 'appA'), null, 'myspace', null, '1 post')$$, 'bad_input', 'unknown channel');
select pg_temp.ok((select kind from public.promo_list() where id = (select v from t where k = 'tt')) = 'paid_ad', 'the TikTok item is listed as an Advertisement');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ok((select count(*) from public.promo_list() where id = (select v from t where k = 'tt')) = 0, 'a chapter leader does not see paid ad items');
reset role;

\echo '--- 8f. the sponsor''s recap: their own items only, never the owner name or notes, Reports switch'
select pg_temp.act(pg_temp.m(1));
select pg_temp.ok((select count(*) from public.sponsor_promo_recap((select v from t where k = 'appA'))) = 5, 'Ana sees her 5 items (the cancelled one is left out)');
select pg_temp.ok((select evidence_url from public.sponsor_promo_recap((select v from t where k = 'appA')) where channel = 'facebook') = 'https://facebook.com/flameph/posts/1', 'delivered item shows its evidence link');
select pg_temp.ok(not exists (select 1 from public.sponsor_promo_recap((select v from t where k = 'appA')) x where x::text ~ '(Mika|booth photo)'), 'no deliverable owner name or internal note');
select pg_temp.refused($$select * from public.sponsor_promo_recap((select v from t where k = 'appB'))$$, 'not_allowed', 'not another sponsor''s recap');
reset role;
update public.settings set value = value || '{"reports": false}' where key = 'sponsor_pilot';
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select * from public.sponsor_promo_recap((select v from t where k = 'appA'))$$, 'reports_off', 'Reports off: the sponsor recap is hidden');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ok((select count(*) from public.sponsor_promo_recap((select v from t where k = 'appA'))) = 5, 'a coordinator in scope still sees it');
reset role;

\echo '--- 8g. clean-up keeps the numbers'
insert into public.ad_metric_seen (fingerprint, seen_on) values (md5('old') || md5('old2'), current_date - 5);
select pg_temp.act('service');
select pg_temp.ok(public.ad_metric_purge() >= 1, 'old duplicate-guard codes deleted');
reset role;
select pg_temp.ok(pg_temp.vc('adC', 'chapter_locality') = 2, 'the daily numbers stay');

\echo ''
\echo 'ALL 0052 TESTS PASSED'
