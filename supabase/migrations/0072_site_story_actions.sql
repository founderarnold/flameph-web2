-- 0072: react to and reply to a story while staying on the other FLAME PH site (owner, 23 Dec 2026: "the screen of
-- flameph.org keeps on popping up" while using stories on marketplaceph.com, negosyodepot.com and managerspizza.com).
--
-- Before: a heart or a reply on another site's story opened flameph.org. Now the other site's server sends the action to
-- flameph.org's server (POST /api/ecosystem/story-actions, signed with that site's own key, single use, 5 minutes,
-- for one member it signed in with FLAME PH), and flameph.org saves it here. The member never leaves the site.
--
-- Additive only. No table is created, dropped or renamed; no row is deleted or changed.
--   1. site_story_action(site, member, post, action, value): ONE function, callable ONLY by the flameph.org server
--      (service_role). It acts as that member for the rest of the call (auth.uid() = the member), so every rule that
--      already guards reactions and chats runs exactly as when the member taps on flameph.org: active member, moderator
--      mute, blocks, 20 new chats a day, 30 messages in 10 minutes, blocked words (direct_messages_prepare, 0068), and
--      start_conversation (0021). Extra rules for another site: the post must be published, at most 3 days old and
--      shared by its author to THAT site (feed_posts.share_sites, 0060); no reply to your own story.
--      It reads no message and returns only 'reacted', 'removed' or the chat's id.
--   2. Audit log purpose 'story_action' (the list from 0067 plus this one). Every call is logged by the website.
-- Row level security stays on for every table. Browsers (anon, authenticated) cannot run the function.
-- Undo: supabase/rollback/0072_site_story_actions_undo.sql. Tests (LOCAL only): supabase/tests/0072-database-tests.sql.

begin;

create or replace function public.site_story_action(p_site text, p_member uuid, p_post uuid, p_action text, p_value text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  post public.feed_posts;
  was_claims text := current_setting('request.jwt.claims', true);
  was_sub text := current_setting('request.jwt.claim.sub', true);
  was_role text := current_setting('request.jwt.claim.role', true);
  said text := btrim(coalesce(p_value, ''));
  cid uuid;
  result text;
begin
  if p_site is null or p_site not in ('negosyodepot', 'marketplaceph', 'managerspizza') then raise exception 'unknown_site'; end if;
  if p_action is null or p_action not in ('react', 'unreact', 'reply') then raise exception 'bad_action'; end if;
  if p_member is null or p_post is null then raise exception 'not_found'; end if;
  select * into post from public.feed_posts where id = p_post;
  if post.id is null or post.status <> 'published' or not (p_site = any (post.share_sites))
     or post.created_at < now() - interval '3 days' then
    raise exception 'not_found';
  end if;
  if not public.member_is_active(p_member) or not public.member_is_active(post.author_id) then raise exception 'not_active_member'; end if;

  -- From here on the database sees the member, as if they had tapped on flameph.org (only for this call).
  perform set_config('request.jwt.claims', json_build_object('sub', p_member, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if public.is_blocked_between(p_member, post.author_id) then raise exception 'blocked'; end if;

  if p_action = 'react' then
    if said not in ('like', 'love', 'helpful') then raise exception 'bad_action'; end if;
    if public.member_is_muted(p_member) then raise exception 'moderator_mute'; end if;
    insert into public.feed_reactions (post_id, user_id, kind) values (p_post, p_member, said)
      on conflict (post_id, user_id) do update set kind = excluded.kind;
    result := 'reacted';
  elsif p_action = 'unreact' then
    delete from public.feed_reactions where post_id = p_post and user_id = p_member;
    result := 'removed';
  else
    if post.author_id = p_member then raise exception 'not_found'; end if;
    if char_length(said) not between 1 and 2000 then raise exception 'empty'; end if;
    cid := public.start_conversation(post.author_id);
    -- direct_messages_prepare (0068) checks the member, the other side, blocks, the rate limit and blocked words, and
    -- sets the sender to the member.
    insert into public.direct_messages (conversation_id, body) values (cid, said);
    result := cid::text;
  end if;

  perform set_config('request.jwt.claims', coalesce(was_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(was_sub, ''), true);
  perform set_config('request.jwt.claim.role', coalesce(was_role, ''), true);
  return result;
end $$;
revoke all on function public.site_story_action(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.site_story_action(text, uuid, uuid, text, text) to service_role;

-- 2. Audit log purpose (the list from 0067 plus 'story_action').
alter table public.ecosystem_access_log drop constraint if exists ecosystem_access_log_purpose_check;
alter table public.ecosystem_access_log add constraint ecosystem_access_log_purpose_check
  check (purpose in ('sign_in', 'sign_in_to_hub', 'badge_check', 'session_check', 'logout_notice', 'consent_off_notice',
                     'switch_change', 'business_share', 'site_alert', 'point_event', 'points_check', 'share_offers', 'share_sale',
                     'chat_thread', 'story_action'));

commit;

-- Checks to run after applying (each should return the value shown):
--   a. select has_function_privilege('anon', 'public.site_story_action(text,uuid,uuid,text,text)', 'execute');          -- false
--   b. select has_function_privilege('authenticated', 'public.site_story_action(text,uuid,uuid,text,text)', 'execute'); -- false
--   c. select has_function_privilege('service_role', 'public.site_story_action(text,uuid,uuid,text,text)', 'execute');  -- true
--   d. select pg_get_constraintdef(oid) like '%story_action%' from pg_constraint where conname = 'ecosystem_access_log_purpose_check'; -- true
--   e. select relrowsecurity from pg_class where oid in ('public.feed_reactions'::regclass, 'public.direct_messages'::regclass); -- true, true
