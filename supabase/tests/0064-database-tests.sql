\set ON_ERROR_STOP 1
-- 0064 database tests: business cards, member photos, mutual friends. Run on a LOCAL copy built from migrations
-- 0001-0064, never on the live database. Everything runs in one transaction and is rolled back.
-- People: V views. A has a profile photo. B has no photo but a public business with a logo. C signed in with Google.
-- D signed in with a typed (not allowed) picture link. X blocked V. A and B are Friends with V; A and B are Friends; C asked B.

begin;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000064a0', 'v64@x.test', now(), '{}'),
 ('00000000-0000-0000-0000-0000000064a1', 'a64@x.test', now(), '{}'),
 ('00000000-0000-0000-0000-0000000064a2', 'b64@x.test', now(), '{}'),
 ('00000000-0000-0000-0000-0000000064a3', 'c64@x.test', now(), '{"avatar_url":"https://lh3.googleusercontent.com/a/abc=s96-c"}'),
 ('00000000-0000-0000-0000-0000000064a4', 'd64@x.test', now(), '{"avatar_url":"https://evil.example/x.png"}'),
 ('00000000-0000-0000-0000-0000000064a9', 'x64@x.test', now(), '{}');
update public.profiles set status = 'active', full_name = 'Member ' || right(id::text, 2) where id::text like '00000000-0000-0000-0000-0000000064a%';
update public.profiles set avatar_path = id::text || '/avatar-a.jpg' where id = '00000000-0000-0000-0000-0000000064a1';
insert into public.businesses (id, owner_id, name, slug, logo_url, description) values
 ('00000000-0000-0000-0000-0000000064b2', '00000000-0000-0000-0000-0000000064a2', 'B Bakery', 'b-bakery-64', 'logos/b.png', 'We bake.');
update public.businesses set published = true, publication_status = 'published', lifecycle_status = 'approved', risk_level = 'low'
 where id = '00000000-0000-0000-0000-0000000064b2';
insert into public.friendships (requester_id, addressee_id, status) values
 ('00000000-0000-0000-0000-0000000064a0', '00000000-0000-0000-0000-0000000064a1', 'pending'),
 ('00000000-0000-0000-0000-0000000064a2', '00000000-0000-0000-0000-0000000064a0', 'pending'),
 ('00000000-0000-0000-0000-0000000064a1', '00000000-0000-0000-0000-0000000064a2', 'pending'),
 ('00000000-0000-0000-0000-0000000064a3', '00000000-0000-0000-0000-0000000064a2', 'pending');
-- New requests always start pending (friendships_guard); accept the first three.
update public.friendships set status = 'accepted' where requester_id::text like '00000000-0000-0000-0000-0000000064a%' and addressee_id <> '00000000-0000-0000-0000-0000000064a2'
  or (requester_id = '00000000-0000-0000-0000-0000000064a1' and addressee_id = '00000000-0000-0000-0000-0000000064a2');
insert into public.member_follows (follower_id, followee_id) values
 ('00000000-0000-0000-0000-0000000064a2', '00000000-0000-0000-0000-0000000064a0'),
 ('00000000-0000-0000-0000-0000000064a3', '00000000-0000-0000-0000-0000000064a2');
insert into public.member_blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000064a9', '00000000-0000-0000-0000-0000000064a0');

create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

-- As the viewer V.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000064a0', true);

select pg_temp.ok((select photo from public.member_photos(array['00000000-0000-0000-0000-0000000064a1']::uuid[])) = '00000000-0000-0000-0000-0000000064a1/avatar-a.jpg', 'own photo first');
select pg_temp.ok((select photo from public.member_photos(array['00000000-0000-0000-0000-0000000064a2']::uuid[])) = 'logos/b.png', 'no photo: business logo');
select pg_temp.ok((select photo from public.member_photos(array['00000000-0000-0000-0000-0000000064a3']::uuid[])) like 'https://lh3.googleusercontent.com/%', 'no photo, no business: Google sign-in photo');
select pg_temp.ok((select photo from public.member_photos(array['00000000-0000-0000-0000-0000000064a4']::uuid[])) is null, 'a picture link from any other host is never shown');
select pg_temp.ok(not exists (select 1 from public.member_photos(array['00000000-0000-0000-0000-0000000064a9']::uuid[])), 'blocked member left out');
select pg_temp.ok(pg_temp.fails($$select public.member_photo_of('00000000-0000-0000-0000-0000000064a1')$$), 'member_photo_of is not callable by members');

select pg_temp.ok((select mutual from public.mutual_friends(array['00000000-0000-0000-0000-0000000064a2']::uuid[])) = 1, 'V and B share 1 Friend (A)');
select pg_temp.ok((select sample[1] from public.mutual_friends(array['00000000-0000-0000-0000-0000000064a2']::uuid[])) = '00000000-0000-0000-0000-0000000064a1', 'the shared Friend is A');
select pg_temp.ok(not exists (select 1 from public.mutual_friends(array['00000000-0000-0000-0000-0000000064a3']::uuid[])), 'a pending request is not a Friend');

select pg_temp.ok((public.member_business_card('00000000-0000-0000-0000-0000000064a2')->'business'->>'slug') = 'b-bakery-64', 'card shows the public listing');
select pg_temp.ok((public.member_business_card('00000000-0000-0000-0000-0000000064a2')->>'friends')::int = 2, 'B has 2 Friends');
select pg_temp.ok((public.member_business_card('00000000-0000-0000-0000-0000000064a2')->>'followers')::int = 1, 'B has 1 follower');
select pg_temp.ok((public.member_business_card('00000000-0000-0000-0000-0000000064a2')->>'follows_you')::boolean, 'B follows V');
select pg_temp.ok((public.member_business_card('00000000-0000-0000-0000-0000000064a2')->>'points_earned') is not null, 'points earned shown');
select pg_temp.ok(not (public.member_business_card('00000000-0000-0000-0000-0000000064a2') ? 'mobile'), 'never the mobile number');
select pg_temp.ok(not (public.member_business_card('00000000-0000-0000-0000-0000000064a2') ? 'balance'), 'never the points balance');
select pg_temp.ok((public.member_business_card(lower(public.member_business_card('00000000-0000-0000-0000-0000000064a1')->>'member_code'))->>'id') = '00000000-0000-0000-0000-0000000064a1', 'found by member code');
select pg_temp.ok(public.member_business_card('00000000-0000-0000-0000-0000000064a9') is null, 'blocked: no card');
select pg_temp.ok(public.member_business_card('not-a-key') is null, 'bad key: no card');
select pg_temp.ok((public.member_business_card('00000000-0000-0000-0000-0000000064a0')->>'is_me')::boolean, 'own card says it is mine');

-- Signed out.
reset role;
set local role anon;
select pg_temp.ok(pg_temp.fails($$select public.member_business_card('00000000-0000-0000-0000-0000000064a2')$$), 'visitors cannot read cards');
select pg_temp.ok(pg_temp.fails($$select * from public.member_photos(array['00000000-0000-0000-0000-0000000064a2']::uuid[])$$), 'visitors cannot read photos');
reset role;

rollback;
