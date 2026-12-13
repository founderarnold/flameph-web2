\set ON_ERROR_STOP 1
-- Campaign builder (0050) database tests. Run on a LOCAL copy built from migrations 0001-0050, never on the live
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

\echo '--- 1. switch off: nothing can be saved and nothing is shown'
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid'))$$, 'campaigns_off', 'save while the campaign switch is off');
select pg_temp.ok(not (public.campaign_builder_options()->>'on')::boolean, 'builder knows the switch is off');
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 0, 'visitor: no cards');
select pg_temp.refused($$select public.campaign_builder_options()$$, '!privilege', 'visitor cannot open the builder');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), '{}')$$, '!privilege', 'visitor cannot save');
select pg_temp.refused($$select * from public.ad_campaigns$$, '!privilege', 'visitor cannot read campaigns');
select pg_temp.refused($$select * from public.ad_campaign_history$$, '!privilege', 'visitor cannot read history');
select pg_temp.refused($$select public.campaign_health_sweep()$$, '!privilege', 'visitor cannot run the sweep');
select pg_temp.ok((select count(*) from public.ad_packages) = 6, 'visitor may read the 6 package names');
reset role;
update public.settings set value = jsonb_set(value, '{campaigns}', 'true') where key = 'sponsor_pilot';

\echo '--- 2. builder options: only the owner''s PUBLIC listings, published mini-websites, public pictures and links'
select pg_temp.act(pg_temp.m(1));
insert into j select 'opt1', public.campaign_builder_options();
select pg_temp.ok(jsonb_array_length((select v from j where k = 'opt1')->'businesses') = 1, 'Ana sees her 1 public listing');
select pg_temp.ok((select count(*) from jsonb_array_elements((select v from j where k = 'opt1')->'businesses'->0->'sources') s where s->>'kind' = 'minisite') = 1, 'only the published mini-website is offered');
select pg_temp.ok((select count(*) from jsonb_array_elements((select v from j where k = 'opt1')->'businesses'->0->'images')) = 5, 'logo, cover, 2 photos and 1 product photo');
select pg_temp.ok((select count(*) from jsonb_array_elements((select v from j where k = 'opt1')->'businesses'->0->'destinations') d
                   where d->>'url' in ('https://www.flameph.org/members/cavite-coffee', 'https://www.flameph.org/business/cavite-coffee',
                                       'https://cavitecoffee.test/cold-brew', 'https://cavitecoffee.test', 'https://www.flameph.org/members/cavite-coffee#products')) = 5,
  'links: listing page, products, mini-website, product link, website');
select pg_temp.ok(not ((select v from j where k = 'opt1')::text like '%secret1%' or (select v from j where k = 'opt1')::text like '%0917%'), 'no contact details in the builder data');
reset role;
select pg_temp.act(pg_temp.m(3));
select pg_temp.ok(jsonb_array_length(public.campaign_builder_options()->'businesses') = 0 and (public.campaign_builder_options()->>'not_public_count')::int = 1,
  'Draft Bakery is not public: nothing to choose, counted as not public');
reset role;

\echo '--- 3. saving: ownership, public assets, allowed links, areas'
select pg_temp.act(pg_temp.m(1));
insert into t select 'paid', public.campaign_save('aaaaaaaa-0000-0000-0000-000000000001', (select v from j where k = 'paid'));
select pg_temp.ok((select public.campaign_save('aaaaaaaa-0000-0000-0000-000000000001', (select v from j where k = 'paid'))) = (select v from t where k = 'paid'), 'retry returns the same campaign');
select pg_temp.ok((select status from public.ad_campaigns where id = (select v from t where k = 'paid')) = 'draft', 'saved as a draft');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"business_id":"22222222-0000-0000-0000-000000000002"}')$$, 'not_your_business', 'someone else''s listing');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"image_path":"https://cdn.other.test/stolen.jpg"}')$$, 'image_not_public', 'a picture that is not on the listing');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"destination_url":"https://scam.test/win"}')$$, 'destination_not_allowed', 'a link that is not one of the business''s own');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"destination_url":"http://cavitecoffee.test"}')$$, 'destination_not_allowed', 'a plain http link');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"source_kind":"minisite","source_ref":"55555555-0000-0000-0000-000000000002"}')$$, 'source_unpublished', 'an unpublished mini-website');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"source_kind":"product","source_ref":"44444444-0000-0000-0000-000000000002"}')$$, 'source_unpublished', 'another business''s product');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"package":"sponsor_featured"}')$$, 'package_missing', 'a paid ad asking for a sponsor package');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"placements":[{"placement":"event_meet_sponsors"}]}')$$, 'sponsor_only_placement', 'a paid ad in Meet the Sponsors');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"placements":[{"placement":"home_sponsor_spotlight"}]}')$$, 'sponsor_only_placement', 'a paid ad in the homepage Sponsor Spotlight');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"placements":[{"placement":"chapter_locality","city_code":"9999999999"}]}')$$, 'bad_area', 'a city that does not exist');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"placements":[{"placement":"sidebar"}]}')$$, 'bad_placement', 'an unknown placement');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"placements":[]}')$$, 'no_placement', 'no placement');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"headline":"Hi"}')$$, 'bad_text', 'headline too short');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"ends_at":"2020-01-01T00:00:00Z"}')$$, 'bad_dates', 'an end date in the past');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"starts_at":"not a date"}')$$, 'bad_input', 'a broken date');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"kind":"workshop_sponsor"}')$$, 'not_a_confirmed_sponsor', 'a sponsor card without a confirmed sponsorship');
-- Outside the pilot area: it saves (a draft), but cannot be sent for review.
insert into t select 'bohol', public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"placements":[{"placement":"chapter_locality","city_code":"0701201000"}]}');
select pg_temp.refused($$select public.campaign_submit((select v from t where k = 'bohol'))$$, 'outside_pilot', 'send a Bohol campaign for review');
reset role;
select pg_temp.act(pg_temp.m(3));
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"business_id":"22222222-0000-0000-0000-000000000003"}')$$, 'business_not_public', 'a listing that is not public');
select pg_temp.refused($$select public.campaign_detail((select v from t where k = 'paid'))$$, 'not_allowed', 'another member opens Ana''s campaign');
select pg_temp.refused($$select public.campaign_submit((select v from t where k = 'paid'))$$, 'bad_status', 'another member sends Ana''s campaign');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000b1');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"business_id":"22222222-0000-0000-0000-0000000000b1"}')$$, 'not_verified', 'email not confirmed');
reset role;
-- Members-only products are never used on a public card.
update public.businesses set field_visibility = '{"products":"members"}' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"source_kind":"product","source_ref":"44444444-0000-0000-0000-000000000001"}')$$, 'source_unpublished', 'a members-only product');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"image_path":"u1/cold.jpg"}')$$, 'image_not_public', 'a members-only product photo');
reset role;
update public.businesses set field_visibility = '{}' where id = '22222222-0000-0000-0000-000000000001';

\echo '--- 4. send for review, type locked, the FLAME PH team approves'
select pg_temp.act(pg_temp.m(1));
select public.campaign_submit((select v from t where k = 'paid'));
select pg_temp.ok((select status from public.campaign_mine() where id = (select v from t where k = 'paid')) = 'submitted', 'Ana sees: submitted');
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"kind":"workshop_sponsor"}', (select v from t where k = 'paid'))$$, 'kind_locked', 'turn the paid ad into a sponsor card');
select pg_temp.refused($$select public.ad_campaign_save(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'paid_ad', 'Old way', 'Go', 'https://www.flameph.org')$$, '!privilege', 'the old 0046 save is no longer callable');
select pg_temp.refused($$select public.ad_campaign_submit((select v from t where k = 'paid'))$$, '!privilege', 'the old 0046 submit is no longer callable');
reset role;
select pg_temp.refused($$update public.ad_campaigns set kind = 'workshop_sponsor' where id = (select v from t where k = 'paid')$$, 'kind_locked', 'even a direct database change cannot turn a paid ad into a sponsor');
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.refused($$select public.campaign_review((select v from t where k = 'paid'), 'approve')$$, 'not_allowed', 'a chapter leader cannot approve');
select pg_temp.refused($$select public.campaign_admin_list()$$, 'not_allowed', 'a chapter leader cannot open the campaign list');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.ok((select count(*) from public.campaign_admin_list() where id = (select v from t where k = 'paid') and cardinality(problems) = 0) = 1, 'admin sees it with no problems');
select pg_temp.ok((select count(*) from public.campaign_admin_list() where id = (select v from t where k = 'bohol')) = 0, 'drafts are not in the review list');
select pg_temp.refused($$select public.campaign_review((select v from t where k = 'paid'), 'approve', null, null, 5)$$, 'rotation_not_in_package', 'share 5 is more than Local Advertisement allows');
select pg_temp.refused($$select public.campaign_review((select v from t where k = 'paid'), 'approve', null, null, null, 'pinned')$$, '!check', 'a paid ad can never be pinned');
select pg_temp.refused($$select public.campaign_review((select v from t where k = 'paid'), 'approve', null, 'sponsor_featured')$$, 'package_missing', 'a paid ad cannot get a sponsor package');
select pg_temp.refused($$select public.campaign_review((select v from t where k = 'paid'), 'reject')$$, 'reason_needed', 'reject without a reason');
select pg_temp.ok(public.campaign_detail((select v from t where k = 'paid'))->'campaign'->>'status' = 'submitted', 'refused approvals changed nothing');
select public.campaign_review((select v from t where k = 'paid'), 'approve', 'Looks good', 'ad_events', 3, 'weighted');
select pg_temp.ok((select x->>'status' = 'approved' and x->>'package' = 'ad_events' and (x->>'rotation_weight')::int = 3 from (select public.campaign_detail((select v from t where k = 'paid'))->'campaign' x) q), 'approved with package Events Advertisement, share 3');
reset role;

\echo '--- 5. serving: placement switch, area matching, label, no private data'
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 0, 'placement switch off: nothing shown');
reset role;
update public.settings set value = jsonb_set(value, '{placements,chapter_locality}', 'true') where key = 'sponsor_pilot';
update public.settings set value = jsonb_set(value, '{placements,event_meet_sponsors}', 'true') where key = 'sponsor_pilot';
update public.settings set value = jsonb_set(value, '{placements,home_sponsor_spotlight}', 'true') where key = 'sponsor_pilot';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 1, 'City of Imus page: 1 card');
select pg_temp.ok((select label = 'Advertisement' and image_path = 'u1/p1.jpg' and business_name = 'Cavite Coffee Roaster' and business_category = 'Food'
                   and business_city = 'Imus' and not pinned from public.campaign_cards('chapter_locality', '0402109000')), 'labelled Advertisement, picture and name come from the listing');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0403405000')) = 0, 'City of Calamba page: none (different city)');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality')) = 0, 'a page with no place: none (no guessing)');
select pg_temp.ok((select count(*) from public.ad_cards('chapter_locality', '0402109000')) = 1, 'the 0046 ad_cards gives the same card');
select pg_temp.ok((select count(*) from public.campaign_cards('event_meet_sponsors', '0402109000', '33333333-0000-0000-0000-000000000001')) = 0, 'never in Meet the Sponsors');
select pg_temp.ok(not exists (select 1 from public.campaign_cards('chapter_locality', '0402109000') x where x::text like '%secret1%' or x::text like '%0917%'), 'no contact details in a card');
reset role;

\echo '--- 6. the picture, listing or link stops being public: hidden at once, paused by the sweep'
update public.businesses set photos = array['u1/p2.jpg'] where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 0, 'picture removed from the listing: card hidden at once');
reset role;
select pg_temp.act('service');
select pg_temp.ok((public.campaign_health_sweep()->>'paused')::int = 1, 'sweep pauses 1 campaign');
reset role;
select pg_temp.ok((select status = 'paused' and pause_reason = 'asset_unpublished' from public.ad_campaigns where id = (select v from t where k = 'paid')), 'paused: picture no longer public');
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.campaign_resume((select v from t where k = 'paid'))$$, 'not_allowed', 'owner cannot resume an automatic pause');
reset role;
update public.businesses set photos = array['u1/p1.jpg', 'u1/p2.jpg'] where id = '22222222-0000-0000-0000-000000000001';
update public.businesses set website_url = null, published = false, publication_status = 'unpublished' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.campaign_resume((select v from t where k = 'paid'))$$, 'business_not_public', 'admin cannot resume while the listing is unpublished');
reset role;
update public.businesses set published = true, publication_status = 'published' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.campaign_resume((select v from t where k = 'paid'));
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 1, 'listing public again, admin resumed: shown again');
reset role;

\echo '--- 7. owner pause and resume; editing sends it back to review'
select pg_temp.act(pg_temp.m(2));
select pg_temp.refused($$select public.campaign_pause((select v from t where k = 'paid'))$$, 'not_allowed', 'another member pauses Ana''s card');
reset role;
select pg_temp.act(pg_temp.m(1));
select public.campaign_pause((select v from t where k = 'paid'));
select pg_temp.ok((select status = 'paused' and pause_reason = 'owner' from public.ad_campaigns where id = (select v from t where k = 'paid')), 'Ana paused it');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 0, 'paused: not shown');
select public.campaign_resume((select v from t where k = 'paid'));
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 1, 'resumed: shown');
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid') || '{"headline":"New cold brew flavours"}', (select v from t where k = 'paid'));
select pg_temp.ok((select status = 'draft' and package is null from public.ad_campaigns where id = (select v from t where k = 'paid')), 'edited: back to draft, package cleared');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 0, 'edited card is not shown until approved again');
select pg_temp.refused($$select count(*) from public.ad_campaign_history$$, '!privilege', 'history is not readable directly');
select pg_temp.ok(jsonb_array_length(public.campaign_detail((select v from t where k = 'paid'))->'history') >= 7, 'Ana sees the full history in her campaign page');
reset role;

\echo '--- 8. Workshop Sponsor: only after confirmation, only the placements and dates in the accepted offer'
update public.settings set value = jsonb_set(value, '{sponsor_onboarding}', 'true') where key = 'sponsor_pilot';
select pg_temp.act(pg_temp.m(1));
insert into t select 'app1', public.sponsor_apply(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'featured', 'cash', 'Ana Cruz', '33333333-0000-0000-0000-000000000001');
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = 'app1'), 'under_review');
insert into t select 'o1', public.sponsor_send_offer((select v from t where k = 'app1'), 'featured', 'Moved once with 7 days notice', 'Refund if FLAME PH cancels',
  500000, null, jsonb_build_array(jsonb_build_object('channel', 'event_meet_sponsors', 'what', 'Card on the event page',
    'starts', to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD'), 'ends', to_char((now() at time zone 'Asia/Manila')::date + 30, 'YYYY-MM-DD')),
    jsonb_build_object('channel', 'home_sponsor_spotlight', 'what', 'Homepage spotlight', 'starts', to_char((now() at time zone 'Asia/Manila')::date + 5, 'YYYY-MM-DD'))));
reset role;
insert into j values ('spon', jsonb_build_object('business_id', '22222222-0000-0000-0000-000000000001', 'kind', 'workshop_sponsor',
  'application_id', (select v from t where k = 'app1'), 'source_kind', 'product', 'source_ref', '44444444-0000-0000-0000-000000000001',
  'image_path', 'u1/cold.jpg', 'headline', 'Try our cold brew at the workshop', 'cta', 'View products',
  'destination_url', 'https://cavitecoffee.test/cold-brew', 'starts_at', now(), 'ends_at', now() + interval '10 days',
  'placements', jsonb_build_array(jsonb_build_object('placement', 'event_meet_sponsors'))));
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'spon'))$$, 'not_a_confirmed_sponsor', 'a sponsor card before final approval');
select public.sponsor_answer_offer((select v from t where k = 'o1'), (select terms_hash from public.sponsor_offers where id = (select v from t where k = 'o1')), true);
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_confirm((select v from t where k = 'app1'));
reset role;
select pg_temp.act(pg_temp.m(1));
select pg_temp.ok((select count(*) from jsonb_array_elements(public.campaign_builder_options()->'sponsorships')) = 1, 'the confirmed sponsorship is offered in the builder');
insert into t select 'spon', public.campaign_save(gen_random_uuid(), (select v from j where k = 'spon'));
select pg_temp.ok((select event_id = '33333333-0000-0000-0000-000000000001' and requested_package = 'sponsor_featured' from public.ad_campaigns where id = (select v from t where k = 'spon')),
  'linked to the sponsored event; package follows the Featured tier');
-- Homepage spotlight starts 5 days from now in the offer: a card starting today is outside the offer.
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'spon') || jsonb_build_object('placements',
  jsonb_build_array(jsonb_build_object('placement', 'event_meet_sponsors'), jsonb_build_object('placement', 'home_sponsor_spotlight'))), (select v from t where k = 'spon'));
select pg_temp.refused($$select public.campaign_submit((select v from t where k = 'spon'))$$, 'placement_not_in_offer', 'homepage spotlight before its date in the offer');
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'spon') || jsonb_build_object('placements',
  jsonb_build_array(jsonb_build_object('placement', 'chapter_locality', 'city_code', '0402109000'))), (select v from t where k = 'spon'));
select pg_temp.refused($$select public.campaign_submit((select v from t where k = 'spon'))$$, 'placement_not_in_offer', 'a city page the offer does not name');
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'spon') || jsonb_build_object('ends_at', now() + interval '60 days'), (select v from t where k = 'spon'));
select pg_temp.refused($$select public.campaign_submit((select v from t where k = 'spon'))$$, 'placement_not_in_offer', 'running past the end date in the offer');
select public.campaign_save(gen_random_uuid(), (select v from j where k = 'spon'), (select v from t where k = 'spon'));
select public.campaign_submit((select v from t where k = 'spon'));
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.campaign_review((select v from t where k = 'spon'), 'approve', null, null, 5, 'pinned');
reset role;
-- Ben's paid ad (Calamba print shop) for the same city page to check that a paid ad never shows as a sponsor.
select pg_temp.act('anon');
select pg_temp.ok((select label = 'Workshop Sponsor' and pinned and source_title = 'Cold brew 1L' and image_path = 'u1/cold.jpg'
                   from public.campaign_cards('event_meet_sponsors', '0402109000', '33333333-0000-0000-0000-000000000001')), 'Imus event page: Workshop Sponsor card, pinned, about the product');
select pg_temp.ok((select count(*) from public.campaign_cards('event_meet_sponsors', '0403405000', '33333333-0000-0000-0000-000000000002')) = 0, 'Calamba event page: not shown');
select pg_temp.ok((select count(*) from public.campaign_cards('event_meet_sponsors')) = 0, 'no event given: not shown');
reset role;

\echo '--- 9. the sponsorship is cancelled or the product removed: the card disappears'
update public.businesses set field_visibility = '{"products":"members"}' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('event_meet_sponsors', '0402109000', '33333333-0000-0000-0000-000000000001')) = 0, 'product made members-only: hidden');
reset role;
update public.businesses set field_visibility = '{}' where id = '22222222-0000-0000-0000-000000000001';
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.sponsor_set_status((select v from t where k = 'app1'), 'cancelled', 'Event budget changed');
reset role;
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('event_meet_sponsors', '0402109000', '33333333-0000-0000-0000-000000000001')) = 0, 'sponsorship cancelled: hidden');
reset role;
select pg_temp.ok((select status from public.ad_campaigns where id = (select v from t where k = 'spon')) = 'paused', 'sponsor card paused with the cancellation');
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select pg_temp.refused($$select public.campaign_resume((select v from t where k = 'spon'))$$, 'not_a_confirmed_sponsor', 'cannot resume a cancelled sponsor''s card');
reset role;

\echo '--- 10. end time passes: the sweep ends it'
select pg_temp.act(pg_temp.m(1));
select public.campaign_submit((select v from t where k = 'paid'));
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1');
select public.campaign_review((select v from t where k = 'paid'), 'approve', null, 'ad_local', 2);
reset role;
update public.ad_campaigns set ends_at = now() - interval '1 minute' where id = (select v from t where k = 'paid');
select pg_temp.act('anon');
select pg_temp.ok((select count(*) from public.campaign_cards('chapter_locality', '0402109000')) = 0, 'past its end time: not shown');
reset role;
select pg_temp.act('service');
select pg_temp.ok((public.campaign_health_sweep()->>'ended')::int >= 1, 'sweep ends it');
reset role;
select pg_temp.ok((select status from public.ad_campaigns where id = (select v from t where k = 'paid')) = 'ended', 'status ended');
select pg_temp.act(pg_temp.m(1));
select pg_temp.refused($$select public.campaign_save(gen_random_uuid(), (select v from j where k = 'paid'), (select v from t where k = 'paid'))$$, 'not_allowed', 'an ended campaign cannot be edited');
reset role;

\echo ''
\echo 'ALL 0050 TESTS PASSED'
