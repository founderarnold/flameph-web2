-- 0079: Phase 7 Step 10. "Message" and "Call" links from MarketplacePH, NegosyoDepot and Manager's Pizza open the
-- FLAME PH chat with the same person (owner's plan, 24 Dec 2026).
--
-- Only ADDS things. Nothing is deleted or renamed, no chat or message is copied, and no message text is read.
--
-- How a partner chat finds its FLAME PH chat: each site already reports, for every member who signed in with FLAME PH,
-- one linked_threads row per chat (0067), with the site's own chat id in "ref". When BOTH people in that chat have a
-- row with the same site and ref, they are the two people in it. start_linked_chat(site, ref):
--   - works only for a signed-in member who has that row themselves (anyone else: not_in_chat), so a person from
--     another business, or anyone who guessed a link, can't use it;
--   - needs exactly ONE other person with the same row (a branch team, or someone who never signed in with FLAME PH:
--     no_partner);
--   - then uses the normal start_conversation() rules (active member, not muted, not blocked, 20 new chats a day).
--     A new chat is a normal message request: nobody is marked as "accepted", so the call rules (0075) stay as they are.
-- It returns only the FLAME PH chat's id, never the other person's id.

create index if not exists linked_threads_source_ref on public.linked_threads (source, ref);

create or replace function public.start_linked_chat(p_source text, p_ref text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); others uuid[];
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_source is null or p_ref is null or p_source not in ('marketplaceph', 'managerspizza', 'negosyodepot')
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
