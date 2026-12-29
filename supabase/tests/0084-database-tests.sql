\set ON_ERROR_STOP 1
-- 0084 database tests: real estate referral tracking. Each line prints "ok: <case>".
-- Run on a LOCAL copy built from migrations 0001-0084, never on the live database. One transaction, rolled back.

begin;
create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin execute 'set local role ' || who; end $$;
create or replace function pg_temp.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return 'none'; exception when others then return case when sqlstate = '42501' then 'denied' else sqlerrm end; end $$;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'ana@sample.test'), ('a0000000-0000-4000-8000-000000000002', 'ben@sample.test'), ('a0000000-0000-4000-8000-000000000003', 'buyer@sample.test');
\set ana '''a0000000-0000-4000-8000-000000000001''::uuid'
\set ben '''a0000000-0000-4000-8000-000000000002''::uuid'
\set cara '''a0000000-0000-4000-8000-000000000003''::uuid'

-- A request the way the website saves it: the 0013 trigger makes the inquiry.
create or replace function pg_temp.ask(p_mobile text, p_email text, p_user uuid, p_data jsonb, p_days int default 0) returns uuid language plpgsql as $$
declare s uuid; i uuid;
begin
  insert into public.submissions (type, name, email, mobile, data, user_id) values ('real-estate-property', 'Sample', p_email, p_mobile, p_data, p_user) returning id into s;
  update public.property_inquiries set created_at = now() - make_interval(days => p_days) where submission_id = s returning id into i;
  return i;
end $$;
create or replace function pg_temp.add(p_ref uuid, p_inq uuid, p_src text default 'link') returns text language sql as $$
  select result from public.property_referral_add(p_ref, p_src, p_inq) $$;

select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0917 111 2222', 'x1@sample.test', null, '{}')) = 'counted', 'a first introduction counts');
select pg_temp.ok(pg_temp.add(:ben, pg_temp.ask('+63 917 111 2222', 'other@sample.test', null, '{}')) = 'earlier', 'the same number written another way through a second partner does not');
select pg_temp.ok(pg_temp.add(:ben, pg_temp.ask('0917 999 0000', ' X1@Sample.test ', null, '{}')) = 'earlier', 'the same email does not either');
select pg_temp.ok(pg_temp.add(:ben, pg_temp.ask('0917 111 2222', 'x1@sample.test', null, '{"request_kind":"sell"}')) = 'counted', 'the same person selling is a new introduction');
select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0917 222 3333', 'x2@sample.test', null, '{}')) = 'counted'
  and pg_temp.add(:ana, pg_temp.ask('0917 222 3333', 'x2@sample.test', null, '{}')) = 'counted', 'a second request through the same partner still counts');
select pg_temp.ask('0917 333 4444', 'x3@sample.test', null, '{}');
select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0917 333 4444', 'y3@sample.test', null, '{}')) = 'earlier', 'someone who already asked us directly is not a new introduction');
select pg_temp.ask('0917 444 5555', 'x4@sample.test', null, '{}', 181);
select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0917 444 5555', 'x4@sample.test', null, '{}')) = 'counted', 'after 180 days it is new again');
select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0917 555 6666', 'ana@sample.test', :ana, '{}')) is null, 'nobody refers themselves');

select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0918 000 0001', 'ana@sample.test', :ana, '{"request_kind":"refer_seller","owner_mobile":"0920 111 1111"}'), 'form') = 'counted', 'a partner can refer an owner');
select pg_temp.ok(pg_temp.add(:ana, pg_temp.ask('0918 000 0001', 'ana@sample.test', :ana, '{"request_kind":"refer_seller","owner_mobile":"0920 222 2222"}'), 'form') = 'counted', 'and a second, different owner');
select pg_temp.ok(pg_temp.add(:ben, pg_temp.ask('0918 000 0002', 'ben@sample.test', :ben, '{"request_kind":"refer_seller","owner_mobile":"+639201111111"}'), 'form') = 'earlier', 'the same owner through a second partner does not count');
select pg_temp.ok((select count(*) = 4 from public.property_referrals where who = 'seller'), 'owners are recorded as sellers');

select pg_temp.ok((select result = 'counted' from public.property_referral_add(:ana, 'chat', null, :cara, 'RE-0001')), 'a chat question counts');
select pg_temp.ok((select count(*) = 0 from public.property_referral_add(:ana, 'chat', null, :cara, 'RE-0001')), 'more messages about it add nothing');
select pg_temp.ok((select result = 'earlier' from public.property_referral_add(:ben, 'chat', null, :cara, 'RE-0002')), 'another partner cannot claim the same person');
select pg_temp.ok(pg_temp.add(:ben, pg_temp.ask('0917 777 8888', 'buyer@sample.test', :cara, '{}')) = 'earlier', 'also not when that person later sends the form');
select pg_temp.ok((select count(*) = 0 from public.property_referral_add(:cara, 'chat', null, :cara, 'RE-0003')), 'nobody refers themselves in chat');
select pg_temp.ok(pg_temp.err($$select public.property_referral_add('a0000000-0000-4000-8000-000000000001', 'gift')$$) = 'bad_input', 'an unknown source is refused');

select pg_temp.act('authenticated');
select pg_temp.ok(pg_temp.err('select * from public.property_referrals') = 'denied', 'members cannot read the table');
select pg_temp.ok(pg_temp.err($$select public.property_referral_add('a0000000-0000-4000-8000-000000000001', 'chat')$$) = 'denied', 'members cannot add a referral');
select pg_temp.act('anon');
select pg_temp.ok(pg_temp.err('select * from public.property_referrals') = 'denied', 'visitors cannot read the table');
reset role;

delete from auth.users where id = :cara;
select pg_temp.ok((select count(*) = 0 from public.property_referrals where client_id is not null), 'when a buyer deletes their account, their chat referral goes too');
rollback;
