\set ON_ERROR_STOP 1
-- Sponsors, kiosks and ad placements (0046) database tests. Run on a LOCAL copy built from migrations 0001-0046, never on
-- the live database. Every line that expects a refusal stops the run if the refusal does not come.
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
select pg_temp.ok(not exists (select 1 from jsonb_each_text((select value->'placements' from public.settings where key = 'sponsor_pilot')) where value <> 'false'), 'every placement switch off');
select pg_temp.ok((select value->>'enabled' from public.settings where key = 'workshop_pilot') = 'false', 'attendee pilot (0045) still off, untouched');
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'cash', 'Ana', '33333333-0000-0000-0000-000000000001')$$, 'sponsor_off', 'apply while sponsor onboarding is off');
select pg_temp.refused($$select public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'paid_ad', 'Cold brew', 'View', 'https://www.flameph.org/x')$$, 'campaigns_off', 'campaign while campaigns are off');
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('home_sponsor_spotlight')) = 0, 'visitor: no cards while placement off');
select pg_temp.ok((select count(*) from public.event_sponsor_numbers('33333333-0000-0000-0000-000000000001')) = 0, 'visitor: no sponsor numbers while onboarding off');
reset role;

\echo '--- 2. visitors and members cannot read or write the tables directly'
select pg_temp.act('anon');
select pg_temp.refused('select * from public.sponsor_applications', '!privilege', 'visitor reads applications');
select pg_temp.refused('select * from public.ad_campaigns', '!privilege', 'visitor reads campaigns');
select pg_temp.refused('select * from public.ad_metrics_daily', '!privilege', 'visitor reads metrics');
select pg_temp.refused('select * from public.event_kiosks', '!privilege', 'visitor reads kiosks');
select pg_temp.refused($$select public.sponsor_queue()$$, '!privilege', 'visitor calls coordinator queue');
select pg_temp.refused($$select public.ad_metric_record(gen_random_uuid(), 'kiosk_qr', 'view', 'abcdefabcdefabcdef')$$, '!privilege', 'visitor records a view directly');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$insert into public.sponsor_applications (applicant_id, business_id, kind, city_code, tier, contribution, contact_name, request_key) values (auth.uid(), '22222222-0000-0000-0000-000000000001', 'area', '0402109000', 'community', 'cash', 'Ana', gen_random_uuid())$$, '!privilege', 'member inserts application directly');
select pg_temp.refused($$update public.ad_campaigns set status = 'approved'$$, '!privilege', 'member approves own campaign directly');
select pg_temp.refused($$select * from public.sponsor_status_history$$, '!privilege', 'member reads status history');
select pg_temp.refused($$select * from public.ad_metric_seen$$, '!privilege', 'member reads duplicate guard');
select pg_temp.refused($$select public.business_is_public('22222222-0000-0000-0000-000000000001')$$, '!privilege', 'member calls internal helper');
select pg_temp.refused($$select public.ad_metric_record(gen_random_uuid(), 'kiosk_qr', 'view', 'abcdefabcdefabcdef')$$, '!privilege', 'member records a view directly');
reset role;

\echo '--- 3. applying: own business, verified account, pilot area, safe to retry, one open per event'
update public.settings set value = jsonb_set(value, '{sponsor_onboarding}', 'true') where key = 'sponsor_pilot';
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'community', 'cash', 'Ana', '33333333-0000-0000-0000-000000000001')$$, 'not_your_business', 'apply with somebody else''s business');
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'cash', 'Ana', null, '0701201000')$$, 'outside_pilot', 'area outside NCR, III, IV-A');
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'cash', 'Ana', '33333333-0000-0000-0000-000000000003')$$, 'event_closed', 'past event');
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'cash', 'Ana')$$, 'bad_input', 'neither event nor area');
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'gold', 'cash', 'Ana', '33333333-0000-0000-0000-000000000001')$$, '!check', 'unknown tier');
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role, anon;
insert into t values ('req1', gen_random_uuid());
insert into t select 'app1', public.sponsor_apply((select v from t where k = 'req1'), '22222222-0000-0000-0000-000000000001', 'kiosk_demo', 'both', 'Ana Cruz',
  '33333333-0000-0000-0000-000000000001', null, 'Cold brew for 200', 'Cold brew', 'https://cavitecoffee.test/cold-brew', true, true, false, false, '09170000001', 'ana@x.test');
select pg_temp.ok(public.sponsor_apply((select v from t where k = 'req1'), '22222222-0000-0000-0000-000000000001', 'kiosk_demo', 'both', 'Ana Cruz', '33333333-0000-0000-0000-000000000001') = (select v from t where k = 'app1'), 'same request again returns the same application (retry safe)');
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'cash', 'Ana', '33333333-0000-0000-0000-000000000001')$$, 'already_applied', 'second open application for the same event');
insert into t select 'area1', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'community', 'in_kind', 'Ana', null, '1380600000');
select pg_temp.ok((select count(*) from public.sponsor_applications) = 2, 'member sees own 2 applications (event + NCR area, NCR has no province)');
select pg_temp.ok((select status from public.sponsor_applications where id = (select v from t where k = 'app1')) = 'applied', 'starts as Applied');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000b1');
select pg_temp.refused($$select public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-0000000000b1', 'community', 'cash', 'U', '33333333-0000-0000-0000-000000000001')$$, 'not_verified', 'email not confirmed');
reset role;
select pg_temp.act(pg_temp.m(2));
insert into t select 'app2', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'kiosk_demo', 'cash', 'Ben', '33333333-0000-0000-0000-000000000001', null, null, null, null, true, false, false, false);
insert into t select 'app3', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'community', 'cash', 'Ben', '33333333-0000-0000-0000-000000000002');
select pg_temp.ok((select count(*) from public.sponsor_applications) = 2, 'another member sees only their own applications, not Ana''s');
reset role;

\echo '--- 4. kiosks are always available to sponsors with no booth on application (applying holds nothing)'
update public.settings set value = jsonb_set(value, '{kiosks}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.refused($$select public.event_kiosk_add('33333333-0000-0000-0000-000000000001', 'Booth 1', true)$$, 'not_allowed', 'Calamba leader adds kiosk to Imus event');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
insert into t select 'k1', public.event_kiosk_add('33333333-0000-0000-0000-000000000001', 'Booth 1', true, true, false, false, 'https://maps.x.test/b1');
insert into t select 'k2', public.event_kiosk_add('33333333-0000-0000-0000-000000000001', 'Booth 2', false);
reset role;
select pg_temp.ok((select count(*) from public.event_kiosks where application_id is not null) = 0, 'no kiosk given out by applying');
select pg_temp.act('anon');
select pg_temp.ok((select kiosks_free from public.event_sponsor_numbers('33333333-0000-0000-0000-000000000001')) = 1, 'visitor sees 1 free venue-approved kiosk (Booth 2 not venue-approved)');
select pg_temp.ok((select confirmed_seats from public.event_sponsor_numbers('33333333-0000-0000-0000-000000000001')) = 0, 'visitor sees seat count only, no names');
reset role;

\echo '--- 5. coordinators: own scope only; contacts only for them'
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.ok((select count(*) from public.sponsor_queue()) = 2, 'Cavite leader sees the 2 Imus applications only');
select pg_temp.ok((select contact_phone from public.sponsor_queue() where id = (select v from t where k = 'app1')) = '09170000001', 'coordinator sees the sponsor contact');
select pg_temp.refused($$select public.sponsor_set_status((select v from t where k = 'app3'), 'under_review')$$, 'not_allowed', 'Cavite leader acts on a Calamba application');
select pg_temp.refused($$select public.sponsor_set_status((select v from t where k = 'app1'), 'confirmed')$$, 'bad_status', 'skip straight to Confirmed');
select public.sponsor_set_status((select v from t where k = 'app1'), 'under_review', 'looks good');
select public.sponsor_set_status((select v from t where k = 'app2'), 'under_review');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.sponsor_queue()) = 1, 'Calamba leader sees only the Calamba application');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select count(*) from public.sponsor_queue()) = 4, 'admin sees all 4 (incl. the NCR area request)');
reset role;
select pg_temp.act(pg_temp.m(4));
select pg_temp.refused($$select public.sponsor_queue()$$, 'not_allowed', 'ordinary member opens the queue');
reset role;

\echo '--- 6. offers: exact version accepted; final approval by admins; kiosks cannot be double booked'
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
insert into t select 'o1', public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Full refund of cash if cancelled by FLAME PH',
  200000, '200 cups cold brew', '[{"placement":"event_meet_sponsors"},{"channel":"facebook","what":"1 thank-you post"}]', true);
insert into t select 'o1b', public.sponsor_send_offer((select v from t where k = 'app1'), 'kiosk_demo', 'Moved once with 7 days notice', 'Full refund of cash if cancelled by FLAME PH',
  250000, '200 cups cold brew', '[{"placement":"event_meet_sponsors"}]', true);
insert into t select 'o2', public.sponsor_send_offer((select v from t where k = 'app2'), 'kiosk_demo', 'Moved once', 'No refund within 3 days', 100000, null, '[]', true);
reset role;
select pg_temp.ok((select withdrawn_at is not null from public.sponsor_offers where id = (select v from t where k = 'o1')), 'a new offer version replaces the open one');
select pg_temp.act(pg_temp.m(2));
select pg_temp.refused($$select public.sponsor_answer_offer((select v from t where k = 'o1b'), 'x', true)$$, 'not_allowed', 'another member accepts Ana''s offer');
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.sponsor_answer_offer((select v from t where k = 'o1'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o1')), true)$$, 'offer_closed', 'accept the replaced version');
select pg_temp.refused($$select public.sponsor_answer_offer((select v from t where k = 'o1b'), 'not-the-terms', true)$$, 'offer_changed', 'accept with a different terms fingerprint');
select public.sponsor_answer_offer((select v from t where k = 'o1b'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o1b')), true);
reset role;
select pg_temp.act(pg_temp.m(2));
select public.sponsor_answer_offer((select v from t where k = 'o2'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o2')), true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.sponsor_confirm((select v from t where k = 'app1'))$$, 'not_allowed', 'chapter leader gives final approval');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((public.sponsor_confirm((select v from t where k = 'app1'))->>'kiosk') = 'Booth 1', 'admin confirms Ana: gets Booth 1 (venue-approved, sampling allowed)');
select pg_temp.refused($$select public.sponsor_confirm((select v from t where k = 'app2'))$$, 'no_kiosk_free', 'second kiosk sponsor when the only approved kiosk is taken');
select pg_temp.ok((select status from public.sponsor_queue() where id = (select v from t where k = 'app2')) = 'offer_sent', 'refused confirmation leaves Ben unchanged');
reset role;
select pg_temp.refused($$update public.event_kiosks set application_id = (select v from t where k = 'app1') where label = 'Booth 2'$$, '!unique', 'unique rule: one sponsor cannot hold two kiosks');

\echo '--- 7. campaigns: two labels; paid ads never become sponsors; approval checks public assets and links'
update public.settings set value = jsonb_set(value, '{campaigns}', 'true') where key = 'sponsor_pilot';
select pg_temp.act(pg_temp.m(2));
select pg_temp.refused($$select public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'workshop_sponsor', 'Prints', 'Visit', 'https://www.flameph.org/members/laguna-print', null, null, null, null, (select v from t where k = 'app2'))$$, 'not_a_confirmed_sponsor', 'sponsor card before the sponsor is confirmed');
reset role;
select pg_temp.refused($$insert into public.ad_campaigns (kind, business_id, owner_id, application_id, headline, cta, destination_url, request_key) values ('paid_ad', '22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', (select v from t where k = 'app1'), 'Paid', 'Go', 'https://www.flameph.org', gen_random_uuid())$$, '!check', 'paid ad linked to a sponsorship (rule in the table itself)');
select pg_temp.act(pg_temp.m(1));
insert into t select 'c1', public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'workshop_sponsor', 'Try our cold brew at Booth 1',
  'View products', 'https://www.flameph.org/members/cavite-coffee', null, 'Locally roasted in Imus.', 'https://evil.x.test/other.jpg', 'Cold brew in a glass',
  (select v from t where k = 'app1'), null, null, '[{"placement":"event_meet_sponsors"},{"placement":"home_sponsor_spotlight"},{"placement":"chapter_locality","province_code":"0402100000"}]');
insert into t values ('req-paid', gen_random_uuid());
insert into t select 'c2', public.ad_campaign_save((select v from t where k = 'req-paid'), '22222222-0000-0000-0000-000000000001', 'paid_ad', 'Cold brew delivered',
  'Order now', 'https://elsewhere.x.test/shop', null, null, 'https://cdn.x.test/coffee.jpg', null, null, null, null,
  '[{"placement":"home_sponsor_spotlight"},{"placement":"event_meet_sponsors"}]');
select pg_temp.ok(public.ad_campaign_save((select v from t where k = 'req-paid'), '22222222-0000-0000-0000-000000000001', 'paid_ad', 'Cold brew delivered', 'Order now', 'https://elsewhere.x.test/shop') = (select v from t where k = 'c2'), 'same campaign request again returns the same draft');
select public.ad_campaign_submit((select v from t where k = 'c1'));
select public.ad_campaign_submit((select v from t where k = 'c2'));
select pg_temp.ok((select application_id from public.ad_campaigns where id = (select v from t where k = 'c2')) is null, 'paid ad saved with no sponsorship link');
reset role;
select pg_temp.act(pg_temp.m(3));
select pg_temp.refused($$select public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'paid_ad', 'Hijack', 'Go', 'https://www.flameph.org')$$, 'not_your_business', 'campaign for somebody else''s business');
select pg_temp.ok((select count(*) from public.ad_campaigns) = 0, 'other members cannot see Ana''s campaigns');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.ad_campaign_review((select v from t where k = 'c1'), 'approve')$$, 'not_allowed', 'chapter leader approves a campaign');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.ad_campaign_review((select v from t where k = 'c1'), 'approve')$$, 'image_not_public', 'picture that is not on the business''s public listing');
select pg_temp.refused($$select public.ad_campaign_review((select v from t where k = 'c2'), 'approve')$$, 'destination_not_allowed', 'link to an address not on the allowed list or the listing');
select pg_temp.refused($$select public.ad_campaign_review((select v from t where k = 'c2'), 'reject')$$, 'reason_needed', 'reject without a reason');
select public.ad_campaign_review((select v from t where k = 'c2'), 'reject', 'Use your listing or MarketplacePH link');
reset role;
select pg_temp.act(pg_temp.m(1));
select public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'workshop_sponsor', 'Try our cold brew at Booth 1',
  'View products', 'https://www.flameph.org/members/cavite-coffee', (select v from t where k = 'c1'), 'Locally roasted in Imus.', 'https://cdn.x.test/coffee.jpg', 'Cold brew in a glass',
  (select v from t where k = 'app1'), null, null, '[{"placement":"event_meet_sponsors"},{"placement":"home_sponsor_spotlight"},{"placement":"chapter_locality","province_code":"0402100000"}]');
select public.ad_campaign_submit((select v from t where k = 'c1'));
select public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'paid_ad', 'Cold brew delivered', 'Order now',
  'https://cavitecoffee.test/shop', (select v from t where k = 'c2'), null, 'https://cdn.x.test/coffee.jpg', null, null, null, null,
  '[{"placement":"home_sponsor_spotlight"},{"placement":"event_meet_sponsors"}]');
select public.ad_campaign_submit((select v from t where k = 'c2'));
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.ad_campaign_review((select v from t where k = 'c1'), 'approve', null, 'featured', 3);
select public.ad_campaign_review((select v from t where k = 'c2'), 'approve');
reset role;

\echo '--- 8. public cards: switch per placement, approved fields only, right place, never contacts'
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('home_sponsor_spotlight', null, null, null, 6)) = 0, 'approved, but homepage switch still off: nothing shown');
reset role;
update public.settings set value = jsonb_set(value, '{placements}', '{"home_sponsor_spotlight": true, "event_meet_sponsors": true, "chapter_locality": true}') where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('home_sponsor_spotlight', null, null, null, 6)) = 2, 'homepage: sponsor card + paid ad');
select pg_temp.ok((select string_agg(label, ',' order by label) from public.ad_cards('home_sponsor_spotlight', null, null, null, 6)) = 'Advertisement,Workshop Sponsor', 'each card carries its own label');
select pg_temp.ok((select count(*) from public.ad_cards('event_meet_sponsors', null, '33333333-0000-0000-0000-000000000001', null, 6)) = 1, 'Meet the Sponsors: only the confirmed sponsor, never the paid ad');
select pg_temp.ok((select kiosk_label from public.ad_cards('event_meet_sponsors', null, '33333333-0000-0000-0000-000000000001')) = 'Booth 1', 'sponsor card shows the kiosk number');
select pg_temp.ok((select count(*) from public.ad_cards('event_meet_sponsors', null, '33333333-0000-0000-0000-000000000002', null, 6)) = 0, 'other event: no sponsor card');
select pg_temp.ok((select count(*) from public.ad_cards('chapter_locality', '0402109000')) = 1, 'Imus (Cavite) page: matched by province');
select pg_temp.ok((select count(*) from public.ad_cards('chapter_locality', '0403405000')) = 0, 'Calamba (Laguna) page: location mismatch, nothing');
select pg_temp.ok((select count(*) from public.ad_cards('events_list_block')) = 0, 'placement with switch off: nothing');
select pg_temp.ok((select row_to_json(c)::text from public.ad_cards('home_sponsor_spotlight', null, null, null, 1) c) !~ '0917|secret|@x.test|Ana', 'cards hold no phone, email or contact name');
select pg_temp.refused($$select * from public.ad_cards('home_sponsor_spotlight', null, null, null, 6) where false union all select null,null,null,null,null,null,null,null,null,null,null,null,null,null from public.ad_campaigns$$, '!privilege', 'visitor cannot reach the campaign table around the function');
reset role;
-- Business stops being public -> its cards disappear at once. Then put it back.
update public.businesses set publication_status = 'unpublished', published = false where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('home_sponsor_spotlight', null, null, null, 6)) = 0, 'listing unpublished: cards gone');
reset role;
update public.businesses set publication_status = 'published', published = true where id = '22222222-0000-0000-0000-000000000001';
update public.ad_campaigns set ends_at = now() - interval '1 minute', starts_at = now() - interval '2 days' where id = (select v from t where k = 'c2');
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('home_sponsor_spotlight', null, null, null, 6)) = 1, 'paid ad past its end date: gone');
reset role;

\echo '--- 9. numbers: server only, duplicates counted once, owner sees own report'
select pg_temp.act('service');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'c1'), 'home_sponsor_spotlight', 'view', 'fp-0000000000000001'), 'first view counted');
select pg_temp.ok(not public.ad_metric_record((select v from t where k = 'c1'), 'home_sponsor_spotlight', 'view', 'fp-0000000000000001'), 'same view again: not counted');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'c1'), 'home_sponsor_spotlight', 'click', 'fp-0000000000000002'), 'click counted');
select pg_temp.ok(public.ad_metric_record((select v from t where k = 'c1'), 'kiosk_qr', 'qr_scan', 'fp-0000000000000003'), 'kiosk QR scan counted');
select pg_temp.refused($$select public.ad_metric_record((select v from t where k = 'c1'), 'home_sponsor_spotlight', 'like', 'fp-0000000000000004')$$, 'bad_input', 'unknown kind');
reset role;
select pg_temp.ok((select views from public.ad_metrics_daily where campaign_id = (select v from t where k = 'c1') and placement = 'home_sponsor_spotlight') = 1, 'stored: 1 view');
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select * from public.ad_campaign_report((select v from t where k = 'c1'))$$, 'reports_off', 'report while reports switch is off');
reset role;
update public.settings set value = jsonb_set(value, '{reports}', 'true') where key = 'sponsor_pilot';
select pg_temp.act(pg_temp.m(1));
select pg_temp.ok((select sum(views + clicks + qr_scans) from public.ad_campaign_report((select v from t where k = 'c1'))) = 3, 'owner report: 1 view, 1 click, 1 scan');
reset role;
select pg_temp.act(pg_temp.m(2));
select pg_temp.refused($$select * from public.ad_campaign_report((select v from t where k = 'c1'))$$, 'not_allowed', 'another member reads Ana''s report');
reset role;

\echo '--- 10. cancelling a sponsor frees the kiosk and pauses its card; history is kept'
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = 'app1'), 'cancelled', 'venue changed');
select pg_temp.ok((public.sponsor_confirm((select v from t where k = 'app2'))->>'kiosk') = 'Booth 1', 'Booth 1 freed and given to the next confirmed sponsor');
reset role;
select pg_temp.ok((select status from public.ad_campaigns where id = (select v from t where k = 'c1')) = 'paused', 'cancelled sponsor''s card paused');
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('event_meet_sponsors', null, '33333333-0000-0000-0000-000000000001', null, 6)) = 0, 'cancelled sponsor no longer shown');
reset role;
select pg_temp.ok((select count(*) from public.sponsor_status_history where application_id = (select v from t where k = 'app1')) >= 5, 'full status history kept');
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.sponsor_withdraw((select v from t where k = 'app1'))$$, 'bad_status', 'withdraw after cancellation');
select public.sponsor_withdraw((select v from t where k = 'area1'));
reset role;

\echo '--- 11. switches off again: everything public disappears, rows stay'
update public.settings set value = (select value from public.settings where key = 'sponsor_pilot') - 'placements' || '{"placements": {}, "sponsor_onboarding": false}' where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.ad_cards('home_sponsor_spotlight', null, null, null, 6)) = 0, 'placements off: no cards');
reset role;
select pg_temp.ok((select count(*) from public.sponsor_applications) = 4 and (select count(*) from public.ad_campaigns) = 2, 'all captured rows kept');
\echo 'ALL 0046 TESTS PASSED'
