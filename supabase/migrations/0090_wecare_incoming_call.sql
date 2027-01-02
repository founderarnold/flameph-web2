-- 0090: WeCare shows an incoming call.
--   A relative, patient or doctor who has only WeCare open did not see that someone in their care circle was calling
--   them on FLAME PH. care_ringing says in which care circle chats a call is ringing for one member right now.
--   WeCare's own codes only: no names, no call id, and nothing about a call that was answered, missed or ended.
-- Adds one function and changes nothing that exists. Undo: supabase/rollback/0090_wecare_incoming_call_undo.sql
-- Tests (local copy only): supabase/tests/0090-database-tests.sql
begin;
create or replace function public.care_ringing(p_user uuid) returns table (ref text)
language sql stable security definer set search_path = public as $$
  select distinct l.ref
  from public.calls k join public.care_links l on l.conversation_id = k.conversation_id
  where k.callee_id = p_user and k.status = 'ringing' and k.started_at > now() - interval '60 seconds'
    and not public.is_blocked_between(l.member_a, l.member_b);
$$;
revoke all on function public.care_ringing(uuid) from public, anon, authenticated;
grant execute on function public.care_ringing(uuid) to service_role;
commit;
