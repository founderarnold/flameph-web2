-- Undo 0070: group chats and announcement channels. Roll the app back to before the 0070 PR first.
-- Lost: every group chat (kind 'chat') and channel with their messages, reactions, bans and the new member settings
-- (roles, approvals, alert choices, read positions), and reports about group messages. Industry and chapter groups
-- and their members stay (chapter groups opened by 0070 stay too: join_group would open them the same way).
begin;

-- Reports about group messages (their target is gone after this undo).
delete from public.moderation_reports where target_type = 'group_message';
alter table public.moderation_reports drop constraint if exists moderation_reports_target_type_check;
alter table public.moderation_reports add constraint moderation_reports_target_type_check
  check (target_type in ('post', 'comment', 'member', 'listing', 'message', 'record'));

-- The three moderation functions exactly as 0022 left them.
create or replace function public.moderation_reports_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); system boolean := new.reason = 'automatic' and pg_trigger_depth() > 1; rec public.transaction_records;
begin
  if system or (me is null and current_user in ('postgres', 'service_role', 'supabase_admin')) then
    new.reporter_id := null;
  else
    if me is null then raise exception 'not_signed_in'; end if;
    if not public.member_is_active(me) then raise exception 'not_active_member'; end if;
    if new.reason = 'automatic' then raise exception 'invalid_reason'; end if;
    new.reporter_id := me;
    if (select count(*) from public.moderation_reports r where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 20 then
      raise exception 'report_rate_limit';
    end if;
  end if;
  -- Who owns what is reported, and where it lives (for the chapter queue). Never taken from the reporter.
  if new.target_type = 'post' then
    select p.author_id, p.chapter_id, p.group_id into new.target_owner_id, new.chapter_id, new.group_id from public.feed_posts p where p.id = new.target_id;
  elsif new.target_type = 'comment' then
    select c.author_id, p.chapter_id, p.group_id into new.target_owner_id, new.chapter_id, new.group_id
      from public.feed_comments c join public.feed_posts p on p.id = c.post_id where c.id = new.target_id;
  elsif new.target_type = 'member' then
    select p.id, p.chapter_id, null into new.target_owner_id, new.chapter_id, new.group_id from public.profiles p where p.id = new.target_id;
  elsif new.target_type = 'listing' then
    select b.owner_id, b.chapter_id, null into new.target_owner_id, new.chapter_id, new.group_id from public.businesses b where b.id = new.target_id;
  elsif new.target_type = 'message' then
    -- Only someone in the conversation can report a message. Messages are private: no chapter, so admins handle them.
    select m.sender_id, null, null into new.target_owner_id, new.chapter_id, new.group_id
      from public.direct_messages m join public.conversations c on c.id = m.conversation_id
      where m.id = new.target_id and (new.reporter_id is null or new.reporter_id in (c.member_a, c.member_b));
  elsif new.target_type = 'record' then
    -- A dispute: only one of the two members can file it. The record is held (not counted) until a moderator decides.
    select * into rec from public.transaction_records t where t.id = new.target_id for update;
    if rec.id is null or new.reporter_id is null or new.reporter_id not in (rec.requester_id, rec.provider_id) then raise exception 'not_found'; end if;
    if rec.status not in ('in_progress', 'pending', 'confirmed') then raise exception 'record_locked'; end if;
    new.target_owner_id := case when new.reporter_id = rec.requester_id then rec.provider_id else rec.requester_id end;
    new.chapter_id := null; new.group_id := null;
    update public.transaction_records set held_status = status, status = 'disputed', disputed_by = new.reporter_id, disputed_at = now()
      where id = rec.id;
  else
    raise exception 'not_available_yet';
  end if;
  if new.target_owner_id is null then raise exception 'not_found'; end if;
  if new.reporter_id is not null and new.target_owner_id = new.reporter_id then raise exception 'own_content'; end if;
  new.details := nullif(btrim(coalesce(new.details, '')), '');
  new.status := 'open';
  new.created_at := now();
  new.due_at := now() + interval '24 hours';
  new.resolved_at := null; new.resolved_by := null; new.resolution := null;
  -- Nothing in a chapter or group: no chapter head can take it, so it goes straight to the admin queue.
  if new.chapter_id is null and new.group_id is null then
    new.escalated_at := now(); new.escalation_reason := 'no_chapter';
  else
    new.escalated_at := null; new.escalation_reason := null;
  end if;
  return new;
end $$;

create or replace function public.report_previews(ids uuid[]) returns table (report_id uuid, owner_name text, preview text, link text)
language sql stable security definer set search_path = public as $$
  select r.id,
    coalesce(
      (select b.name from public.businesses b where b.owner_id = r.target_owner_id and b.published order by b.created_at limit 1),
      (select p.full_name from public.profiles p where p.id = r.target_owner_id), 'FLAME PH member'),
    case r.target_type
      when 'post' then (select left(p.body, 400) from public.feed_posts p where p.id = r.target_id)
      when 'comment' then (select left(c.body, 400) from public.feed_comments c where c.id = r.target_id)
      when 'listing' then (select b.name || coalesce(' · ' || b.sector, '') from public.businesses b where b.id = r.target_id)
      when 'member' then (select p.full_name from public.profiles p where p.id = r.target_id)
      when 'message' then (select 'Private message: ' || left(m.body, 400) from public.direct_messages m where m.id = r.target_id)
      when 'record' then (select 'Record, ' || to_char(t.deal_date, 'Mon DD, YYYY') || ' · ' || t.category || ': ' || t.description
          || coalesce(' · amount typed: ' || t.amount::text, '') || ' · ' || coalesce(t.held_status, t.status)
          || case when t.requester_confirmed_at is not null and t.provider_confirmed_at is not null then ' (both confirmed)'
                  when t.requester_confirmed_at is not null or t.provider_confirmed_at is not null then ' (one side confirmed)' else '' end
        from public.transaction_records t where t.id = r.target_id)
    end,
    case r.target_type
      when 'post' then '/posts/' || r.target_id
      when 'comment' then (select '/posts/' || c.post_id || '#comment-' || c.id from public.feed_comments c where c.id = r.target_id)
      when 'listing' then (select '/members/' || b.slug from public.businesses b where b.id = r.target_id)
      when 'member' then (select '/members/' || b.slug from public.businesses b where b.owner_id = r.target_id and b.published order by b.created_at limit 1)
      when 'message' then (select '/members/' || b.slug from public.businesses b where b.owner_id = r.target_owner_id and b.published order by b.created_at limit 1)
      when 'record' then '/records/' || r.target_id
    end
  from public.moderation_reports r
  where r.id = any (ids[1:100])
    and r.target_owner_id is distinct from auth.uid()
    and (public.mod_level() >= 2 or (public.mod_level() = 1 and public.in_chapter_scope(r.chapter_id, r.group_id)));
$$;
revoke all on function public.report_previews(uuid[]) from public;
grant execute on function public.report_previews(uuid[]) to authenticated;

create or replace function public.moderate(p_report uuid, p_action text, p_note text default null, p_days int default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lvl int := public.mod_level();
  r public.moderation_reports;
  post_group uuid;
  until_at timestamptz;
  aid bigint;
  allowed text[];
begin
  if me is null or lvl = 0 then raise exception 'not_moderator'; end if;
  select * into r from public.moderation_reports where id = p_report for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.target_owner_id = me then raise exception 'own_business'; end if;
  if r.target_type = 'listing' and exists (select 1 from public.businesses b where b.id = r.target_id and b.owner_id = me) then raise exception 'own_business'; end if;
  if r.target_type = 'record' and exists (select 1 from public.transaction_records t where t.id = r.target_id and me in (t.requester_id, t.provider_id)) then raise exception 'own_business'; end if;
  if lvl = 1 and not public.in_chapter_scope(r.chapter_id, r.group_id) then raise exception 'out_of_scope'; end if;
  allowed := case lvl
    when 1 then array['dismiss', 'hide_in_group', 'warn', 'mute_7d']
    when 2 then array['dismiss', 'hide_in_group', 'warn', 'mute_7d', 'hide', 'mute', 'suspend', 'verify', 'remove_listing', 'void_record', 'keep_record']
    else array['dismiss', 'hide_in_group', 'warn', 'mute_7d', 'hide', 'mute', 'suspend', 'verify', 'remove_listing', 'ban', 'void_record', 'keep_record'] end;
  if not p_action = any(allowed) then raise exception 'not_allowed_for_role'; end if;
  p_note := nullif(left(btrim(coalesce(p_note, '')), 500), '');

  if p_action = 'hide_in_group' then
    if r.target_type = 'post' then
      update public.feed_posts set group_hidden = true where id = r.target_id and group_id is not null returning group_id into post_group;
    elsif r.target_type = 'comment' then
      select p.group_id into post_group from public.feed_comments c join public.feed_posts p on p.id = c.post_id where c.id = r.target_id;
      if post_group is not null then update public.feed_comments set status = 'hidden' where id = r.target_id; end if;
    end if;
    if post_group is null then raise exception 'not_in_a_group'; end if;
  elsif p_action = 'hide' then
    if r.target_type = 'post' then update public.feed_posts set status = 'hidden' where id = r.target_id;
    elsif r.target_type = 'comment' then update public.feed_comments set status = 'hidden' where id = r.target_id;
    elsif r.target_type = 'message' then update public.direct_messages set hidden_at = now() where id = r.target_id;
    else raise exception 'not_a_post'; end if;
  elsif p_action in ('mute_7d', 'mute') then
    until_at := now() + make_interval(days => case when p_action = 'mute_7d' then 7 else greatest(1, least(coalesce(p_days, 7), 30)) end);
  elsif p_action = 'suspend' or p_action = 'ban' then
    if exists (select 1 from public.roles x where x.user_id = r.target_owner_id and x.role in ('super_admin', 'admin')) and lvl < 3 then raise exception 'not_allowed_for_role'; end if;
    update public.profiles set status = 'suspended' where id = r.target_owner_id;
    update public.businesses set published = false, publication_status = 'unpublished' where owner_id = r.target_owner_id;
  elsif p_action = 'remove_listing' then
    if r.target_type <> 'listing' then raise exception 'not_a_listing'; end if;
    update public.businesses set published = false, publication_status = 'unpublished', lifecycle_status = 'suspended' where id = r.target_id;
  elsif p_action = 'verify' then
    if r.target_type = 'listing' then update public.businesses set verified = true, verification_status = 'approved' where id = r.target_id; end if;
  elsif p_action = 'void_record' then
    if r.target_type <> 'record' then raise exception 'not_a_record'; end if;
    update public.transaction_records set status = 'voided', voided_at = now(), voided_by = me, void_note = p_note where id = r.target_id;
  elsif p_action = 'keep_record' or (p_action = 'dismiss' and r.target_type = 'record') then
    if r.target_type <> 'record' then raise exception 'not_a_record'; end if;
    perform public.release_record(r.target_id);
  end if;

  insert into public.moderation_actions (report_id, actor_id, actor_role, action, target_type, target_id, target_owner_id, note, until)
    values (r.id, me, public.mod_role_name(lvl), p_action, r.target_type, r.target_id, r.target_owner_id, p_note, until_at)
    returning id into aid;
  if p_action in ('mute_7d', 'mute') then
    insert into public.member_restrictions (user_id, kind, until, action_id) values (r.target_owner_id, 'mute', until_at, aid);
  elsif p_action = 'ban' then
    insert into public.member_restrictions (user_id, kind, until, action_id) values (r.target_owner_id, 'ban', null, aid);
  end if;
  update public.moderation_reports
    set status = case when p_action = 'dismiss' then 'dismissed' else 'actioned' end,
        resolved_at = now(), resolved_by = me, resolution = p_action
    where id = r.id;
  return aid;
end $$;
revoke all on function public.moderate(uuid, text, text, int) from public;
grant execute on function public.moderate(uuid, text, text, int) to authenticated;

-- Live channel rules and the publication.
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists flameph_group_listen on realtime.messages';
    execute 'drop policy if exists flameph_group_send on realtime.messages';
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_messages') then
    alter publication supabase_realtime drop table public.group_messages;
  end if;
end $$;

-- Member and group rules exactly as 0018 left them.
drop policy if exists group_members_read on public.group_members;
create policy group_members_read on public.group_members for select to authenticated using (true);
drop policy if exists group_members_join on public.group_members;
create policy group_members_join on public.group_members for insert to authenticated
  with check (user_id = auth.uid() and public.member_is_active(auth.uid()));
drop policy if exists group_members_leave on public.group_members;
create policy group_members_leave on public.group_members for delete to authenticated using (user_id = auth.uid());
revoke insert on public.group_members from authenticated;
grant select, insert, delete on public.group_members to authenticated;
drop policy if exists community_groups_read on public.community_groups;
create policy community_groups_read on public.community_groups for select to authenticated using (true);
revoke select on public.community_groups from authenticated;
grant select on public.community_groups to authenticated;
drop function if exists public.open_chapter_channel(uuid);
drop function if exists public.group_chat_members(uuid);
drop function if exists public.my_group_chats();
drop function if exists public.hide_group_message(uuid, boolean);
drop function if exists public.remove_group_message(uuid);
drop function if exists public.edit_group_message(uuid, text);
drop function if exists public.react_group_message(uuid, text);
drop function if exists public.mark_group_read(uuid);
drop function if exists public.set_group_notify(uuid, text);
drop function if exists public.leave_group_chat(uuid);
drop function if exists public.unblock_group_member(uuid, uuid);
drop function if exists public.remove_group_member(uuid, uuid, boolean);
drop function if exists public.set_group_role(uuid, uuid, boolean);
drop function if exists public.group_invite_code(uuid);
drop function if exists public.set_group_invite(uuid, boolean, boolean);
drop function if exists public.decide_group_request(uuid, uuid, boolean);
drop function if exists public.join_group_by_invite(text);
drop function if exists public.group_by_invite(text);
drop function if exists public.create_group_chat(text, boolean, text);
drop function if exists public.group_new_code();
drop function if exists public.can_use_group_channel(text);
drop table if exists public.group_message_reactions;
drop table if exists public.group_messages;
drop function if exists public.group_messages_after();
drop function if exists public.group_messages_prepare();
drop table if exists public.group_bans;

-- Group chats and channels go; their member rows go with them (on delete cascade).
delete from public.community_groups where kind in ('chat', 'channel');

drop function if exists public.can_see_group_members(uuid);
drop function if exists public.can_read_group_chat(uuid);
drop function if exists public.my_group_role(uuid);

drop index if exists public.group_members_group_active;
alter table public.group_members drop constraint if exists group_members_role_check;
alter table public.group_members drop constraint if exists group_members_status_check;
alter table public.group_members drop constraint if exists group_members_notify_check;
alter table public.group_members drop column if exists role, drop column if exists status, drop column if exists notify, drop column if exists last_read_at;

drop index if exists public.community_groups_invite;
drop index if exists public.community_groups_hq_channel;
drop index if exists public.community_groups_chapter_channel;
alter table public.community_groups drop constraint if exists community_groups_privacy_check;
alter table public.community_groups drop constraint if exists community_groups_invite_code_check;
alter table public.community_groups drop constraint if exists community_groups_about_check;
alter table public.community_groups drop constraint if exists community_groups_channel_check;
alter table public.community_groups drop column if exists privacy, drop column if exists invite_code, drop column if exists invite_on,
  drop column if exists channel_chapter, drop column if exists about, drop column if exists last_message_at;
alter table public.community_groups drop constraint if exists community_groups_kind_check;
alter table public.community_groups add constraint community_groups_kind_check check (kind in ('industry', 'chapter'));

commit;
