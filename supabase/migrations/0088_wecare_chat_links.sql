-- 0088: FLAME PH WeCare (wecare.flameph.org, private test) may open a FLAME PH chat between two members, the same way
-- MarketplacePH, NegosyoDepot and Manager's Pizza already do (0067, 0079).
--
-- Only ADDS "wecare" to two lists of allowed sites. No table, chat, message, call or member row is read, changed or
-- deleted, and the rules for who may chat or call stay exactly as they are.
-- Undo: supabase/rollback/0088_wecare_chat_links_undo.sql
begin;
alter table public.linked_threads drop constraint if exists linked_threads_source_check;
alter table public.linked_threads add constraint linked_threads_source_check
  check (source in ('marketplaceph', 'managerspizza', 'negosyodepot', 'wecare'));

create or replace function public.start_linked_chat(p_source text, p_ref text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); others uuid[];
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_source is null or p_ref is null or p_source not in ('marketplaceph', 'managerspizza', 'negosyodepot', 'wecare')
     or p_ref !~ '^[A-Za-z0-9:_-]{8,100}$' then raise exception 'not_in_chat'; end if;
  if not exists (select 1 from public.linked_threads t where t.user_id = me and t.source = p_source and t.ref = p_ref) then
    raise exception 'not_in_chat';
  end if;
  select array_agg(distinct t.user_id) into others from public.linked_threads t
   where t.source = p_source and t.ref = p_ref and t.user_id <> me;
  if others is null or cardinality(others) <> 1 then raise exception 'no_partner'; end if;
  return public.start_conversation(others[1]);
end $$;
revoke all on function public.start_linked_chat(text, text) from public, anon;
grant execute on function public.start_linked_chat(text, text) to authenticated;
commit;
