-- 0084: Real estate referral tracking (step 5 of the real estate review, owner GO 28 Dec 2026). Tracking only: which
-- partner introduced each buyer or seller. No money, pay or commission is stored anywhere here.
-- The owner approves this database update separately.
--
-- Additive only. One new table and one new function. Nothing existing is changed or removed.
--
--   1. property_referrals: one row per introduction. It points to the request (property_inquiries, 0013) or, for a
--      question sent in chat, to the member who asked. Names and numbers stay in those records and are not copied here.
--      Only the website's server reads and writes it; pages show a partner a first name and the progress, nothing more.
--   2. property_referral_add(): saves one introduction and applies the rule: the first introduction of a person counts
--      for 180 days. If that person already asked us, or came through another partner, within 180 days, the new one is
--      kept but marked 'earlier'. An admin can change the result after looking. Buyers and sellers are counted apart.
--
-- REUSED: property_inquiries and corporate_h_referral_partners (0013), property_listings (0083), profiles.member_code.
-- Undo: supabase/rollback/0084_property_referrals_undo.sql. Tests (local copy only): supabase/tests/0084-database-tests.sql.

begin;

create table if not exists public.property_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users(id) on delete cascade,
  who text not null check (who in ('buyer', 'seller')),
  source text not null check (source in ('link', 'form', 'chat')),
  inquiry_id uuid unique references public.property_inquiries(id) on delete cascade,
  client_id uuid references auth.users(id) on delete cascade,
  property_code text check (property_code ~ '^RE-[0-9]{4,6}$'),
  result text not null default 'counted' check (result in ('counted', 'earlier', 'removed')),
  -- Progress of a chat question. A request keeps its progress in property_inquiries.status.
  chat_status text not null default 'new' check (chat_status in ('new', 'reviewing', 'contacted', 'matching', 'site_visit', 'closed')),
  -- "Please check this": the partner asks, an admin answers.
  ask text check (char_length(ask) <= 500),
  asked_at timestamptz,
  answer text check (char_length(answer) <= 500),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (inquiry_id is not null or (source = 'chat' and client_id is not null))
);
create index if not exists property_referrals_mine on public.property_referrals (referrer_id, created_at desc);
create index if not exists property_referrals_new on public.property_referrals (created_at desc);
create index if not exists property_referrals_client on public.property_referrals (client_id) where client_id is not null;
-- One row per person and property in chat, however many messages they send.
create unique index if not exists property_referrals_chat on public.property_referrals (client_id, coalesce(property_code, '')) where source = 'chat';

alter table public.property_referrals enable row level security;
revoke all on public.property_referrals from anon, authenticated;
grant select, insert, update, delete on public.property_referrals to service_role;

-- The last 10 digits of a Philippine mobile number, so 0917…, +63917… and 917… are the same person.
create or replace function public.property_phone_key(p text) returns text
language sql immutable set search_path = public as $$
  select case when char_length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 10 then right(regexp_replace(p, '\D', '', 'g'), 10) end
$$;
revoke all on function public.property_phone_key(text) from public, anon, authenticated;
grant execute on function public.property_phone_key(text) to service_role;

create or replace function public.property_referral_add(p_referrer uuid, p_source text, p_inquiry uuid default null, p_client uuid default null, p_property text default null)
returns table (id uuid, result text) language plpgsql security definer set search_path = public as $$
declare
  q public.property_inquiries%rowtype;
  kind text; side text; phone text; mail text; person uuid; since timestamptz := now() - interval '180 days';
  outcome text := 'counted'; new_id uuid;
begin
  if p_referrer is null or p_source is null or p_source not in ('link', 'form', 'chat') then raise exception 'bad_input'; end if;
  -- One at a time, so two introductions of the same person in the same second can't both be first.
  perform pg_advisory_xact_lock(hashtext('property_referrals'));
  if p_source = 'chat' then
    if p_client is null then raise exception 'bad_input'; end if;
    side := 'buyer'; person := p_client;
  else
    select * into q from public.property_inquiries i where i.id = p_inquiry;
    if not found then raise exception 'not_found'; end if;
    kind := coalesce(q.requirement ->> 'request_kind', 'find');
    side := case when kind = 'find' then 'buyer' else 'seller' end;
    if kind = 'refer_seller' then
      phone := public.property_phone_key(q.requirement ->> 'owner_mobile');  -- the owner, not the sender
    else
      phone := public.property_phone_key(q.mobile); mail := nullif(lower(btrim(q.email)), ''); person := q.user_id;
    end if;
  end if;
  if person = p_referrer then return; end if;  -- nobody refers themselves

  -- Another request from the same person in the last 180 days that did not come through this partner.
  if exists (
    select 1 from public.property_inquiries i
    where i.created_at >= since and i.id is distinct from p_inquiry
      and (case when coalesce(i.requirement ->> 'request_kind', 'find') = 'find' then 'buyer' else 'seller' end) = side
      and ((phone is not null and public.property_phone_key(case when i.requirement ->> 'request_kind' = 'refer_seller' then i.requirement ->> 'owner_mobile' else i.mobile end) = phone)
        or (coalesce(i.requirement ->> 'request_kind', 'find') <> 'refer_seller' and ((mail is not null and lower(btrim(i.email)) = mail) or (person is not null and i.user_id = person))))
      and not exists (select 1 from public.property_referrals r where r.inquiry_id = i.id and r.referrer_id = p_referrer and r.result = 'counted')
  ) or (person is not null and exists (
    select 1 from public.property_referrals r
    where r.source = 'chat' and r.client_id = person and r.who = side and r.created_at >= since and r.result = 'counted' and r.referrer_id <> p_referrer
  )) then outcome := 'earlier'; end if;

  insert into public.property_referrals (referrer_id, who, source, inquiry_id, client_id, property_code, result)
  values (p_referrer, side, p_source, case when p_source = 'chat' then null else p_inquiry end, case when p_source = 'chat' then p_client end, p_property, outcome)
  on conflict do nothing returning property_referrals.id into new_id;
  if new_id is null then return; end if;
  return query select new_id, outcome;
end $$;
revoke all on function public.property_referral_add(uuid, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.property_referral_add(uuid, text, uuid, uuid, text) to service_role;

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select relrowsecurity from pg_class where oid = 'public.property_referrals'::regclass;                          -- true
--   b. select count(*) from public.property_referrals;                                                               -- 0
--   c. select has_table_privilege('anon', 'public.property_referrals', 'select'),
--             has_table_privilege('authenticated', 'public.property_referrals', 'select');                            -- false, false
--   d. select has_function_privilege('authenticated', 'public.property_referral_add(uuid, text, uuid, uuid, text)', 'execute'); -- false
