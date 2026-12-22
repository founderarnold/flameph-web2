\set ON_ERROR_STOP 1
-- 0065 database tests: richer profiles and the digital ID. Run on a LOCAL copy built from migrations 0001-0065, never
-- on the live database. Everything runs in one transaction and is rolled back.
-- People: V views. A filled in everything and switched mobile, website, Facebook and affiliations ON. B filled in the
-- same but left every switch OFF. X blocked V.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000065a0', 'v65@x.test', now(), '{}'),
 ('00000000-0000-0000-0000-0000000065a1', 'a65@x.test', now(), '{}'),
 ('00000000-0000-0000-0000-0000000065a2', 'b65@x.test', now(), '{}'),
 ('00000000-0000-0000-0000-0000000065a9', 'x65@x.test', now(), '{}');
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2), mobile = '09171234567'
 where id::text like '00000000-0000-0000-0000-0000000065a%';
insert into public.member_blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000065a9', '00000000-0000-0000-0000-0000000065a0');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

-- Each member fills in their own profile (as themselves, through the normal update rule).
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000065a1', true);
update public.profiles set headline = 'Founder & CEO', id_tags = '{Baker,Caterer,Mentor}', about_business = 'Since 2019.', offerings = 'Kakanin.',
  looking_for = 'Resellers.', website_url = 'https://aling.ph', facebook_url = 'https://facebook.com/aling', cover_path = '00000000-0000-0000-0000-0000000065a1/cover-1.jpg',
  affiliations = '[{"org":"Rotary Club","position":"Member","chapter":"Naga"}]', show_affiliations = true,
  id_show_mobile = true, id_show_website = true, id_show_facebook = true
  where id = '00000000-0000-0000-0000-0000000065a1';
select pg_temp.ok((select headline from public.profiles where id = '00000000-0000-0000-0000-0000000065a1') = 'Founder & CEO', 'a member saves their own profile');
select pg_temp.ok(pg_temp.fails($$update public.profiles set website_url = 'javascript:alert(1)' where id = '00000000-0000-0000-0000-0000000065a1'$$), 'only web links');
select pg_temp.ok(pg_temp.fails($$update public.profiles set facebook_url = 'https://evil.example/facebook.com' where id = '00000000-0000-0000-0000-0000000065a1'$$), 'Facebook link must be Facebook');
select pg_temp.ok(pg_temp.fails($$update public.profiles set id_tags = '{a,b,c,d}' where id = '00000000-0000-0000-0000-0000000065a1'$$), 'at most 3 ID tags');
select pg_temp.ok(pg_temp.fails($$update public.profiles set affiliations = '{"org":"x"}' where id = '00000000-0000-0000-0000-0000000065a1'$$), 'affiliations must be a list');
select pg_temp.ok(pg_temp.fails($$update public.profiles set headline = repeat('x', 81) where id = '00000000-0000-0000-0000-0000000065a1'$$), 'headline at most 80');
update public.profiles set tier = 'champion', status = 'suspended' where id = '00000000-0000-0000-0000-0000000065a1';
select pg_temp.ok((select status from public.profiles where id = '00000000-0000-0000-0000-0000000065a1') = 'active', 'tier and status still protected');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000065a2', true);
update public.profiles set headline = 'Owner', website_url = 'https://b.ph', facebook_url = 'https://facebook.com/b',
  affiliations = '[{"org":"Knights of Columbus","position":"Grand Knight","chapter":""}]'
  where id = '00000000-0000-0000-0000-0000000065a2';
select pg_temp.ok(not (select id_show_mobile or id_show_website or id_show_facebook or show_affiliations from public.profiles where id = '00000000-0000-0000-0000-0000000065a2'), 'every switch starts off');
-- B cannot change A.
update public.profiles set headline = 'hacked' where id = '00000000-0000-0000-0000-0000000065a1';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000065a1', true);
select pg_temp.ok((select headline from public.profiles where id = '00000000-0000-0000-0000-0000000065a1') = 'Founder & CEO', 'nobody edits another member');

-- As the viewer V.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000065a0', true);
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->>'headline' = 'Founder & CEO', 'headline on the card');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->>'looking_for' = 'Resellers.', 'looking for on the card');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->>'cover' like '%/cover-1.jpg', 'cover on the card');
select pg_temp.ok(jsonb_array_length(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->'id_tags') = 3, 'ID tags on the card');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->>'id_mobile' = '09171234567', 'mobile shown when switched on');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->>'id_website' = 'https://aling.ph', 'website shown when switched on');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->>'id_facebook' = 'https://facebook.com/aling', 'Facebook shown when switched on');
select pg_temp.ok(jsonb_array_length(public.member_business_card('00000000-0000-0000-0000-0000000065a1')->'affiliations') = 1, 'affiliations shown when switched on');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a2')->>'id_mobile' is null, 'mobile hidden when off');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a2')->>'id_website' is null, 'website hidden when off');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a2')->>'id_facebook' is null, 'Facebook hidden when off');
select pg_temp.ok(jsonb_array_length(public.member_business_card('00000000-0000-0000-0000-0000000065a2')->'affiliations') = 0, 'affiliations hidden when off');
select pg_temp.ok(not (public.member_business_card('00000000-0000-0000-0000-0000000065a1') ? 'mobile'), 'never the raw mobile field');
select pg_temp.ok(not (public.member_business_card('00000000-0000-0000-0000-0000000065a1') ? 'balance'), 'never the points balance');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000065a9') is null, 'blocked: no card');
-- Other members still cannot read profiles directly.
select pg_temp.ok(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000065a1'), 'profiles stay private: only through the card');

reset role;
set local role anon;
select pg_temp.ok(pg_temp.fails($$select public.member_business_card('00000000-0000-0000-0000-0000000065a1')$$), 'visitors cannot read cards');
reset role;

rollback;
