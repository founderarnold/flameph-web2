"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { notify } from "@/lib/notify";
import { memberCards } from "@/lib/people";
import { MESSAGE_MAX } from "@/lib/messages";
import { GROUP_ABOUT_MAX, GROUP_COLS, MENTION_MAX, cleanName, groupErrorCode, isInviteCode, isNotifyMode, isUuid, type GroupMessage } from "@/lib/group-chats";

// Group chats and channels (0070). Every rule is checked by the database with the member's own sign-in; nothing here
// reads anyone's chats with the master key. These only ask, and send the member back to the right screen.

const s = (v: FormDataEntryValue | null, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const room = (id: string) => `/messages/g/${id}`;
const info = (id: string) => `/messages/g/${id}/info`;
const back = (fd: FormData, fallback: string) => safeNext(s(fd.get("back")), fallback);
const withQ = (path: string, key: string, value: string) => `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;

/** New group chat. The maker becomes its owner, then lands in the group with its invite link ready to share. */
export async function createGroupChat(fd: FormData) {
  const { supabase } = await requireUser("/messages/new-group");
  const name = cleanName(fd.get("name"));
  const about = s(fd.get("about"), GROUP_ABOUT_MAX);
  const { data, error } = await supabase.rpc("create_group_chat", { p_name: name, p_private: fd.get("private") === "1", p_about: about || null });
  if (error || !data) redirect(`/messages/new-group?error=${groupErrorCode(error?.message)}&name=${encodeURIComponent(name)}`);
  revalidatePath("/messages");
  redirect(`${info(String(data))}?note=created`);
}

/** Open an invite link: join (open group) or ask to join (private group). */
export async function joinByInvite(fd: FormData) {
  const code = s(fd.get("code"), 60);
  const { supabase } = await requireUser(`/messages/join/${encodeURIComponent(code)}`);
  if (!isInviteCode(code)) redirect("/messages?msg_error=not_found");
  const [{ data: g }, res] = await Promise.all([
    supabase.rpc("group_by_invite", { p_code: code }).maybeSingle(),
    supabase.rpc("join_group_by_invite", { p_code: code }),
  ]);
  if (res.error) redirect(`/messages/join/${encodeURIComponent(code)}?error=${groupErrorCode(res.error.message)}`);
  const id = (g as { id?: string } | null)?.id;
  revalidatePath("/messages");
  if (res.data === "pending" || !id) redirect(`/messages/join/${encodeURIComponent(code)}?note=asked`);
  redirect(room(id));
}

export type GroupSendResult = { ok: true; message: GroupMessage } | { ok: false; code: string };

/**
 * Send from the live group screen. `clientId` is made by the phone once per message, so a retry or a double tap never
 * makes two. `mentions` are the ids picked from the member list; the database keeps only real members of the group.
 */
export async function sendGroupMessage(groupId: string, text: string, clientId: string, replyTo: string | null, mentions: string[]): Promise<GroupSendResult> {
  const { supabase, user } = await requireUser("/messages");
  if (!isUuid(groupId) || !isUuid(clientId)) return { ok: false, code: "not_found" };
  const body = String(text ?? "").trim().slice(0, MESSAGE_MAX);
  if (!body) return { ok: false, code: "message_length" };
  const ids = (Array.isArray(mentions) ? mentions : []).filter(isUuid).slice(0, MENTION_MAX);
  const row = { group_id: groupId, body, client_id: clientId, reply_to: replyTo && isUuid(replyTo) ? replyTo : null, mentions: ids };
  let { data, error } = await supabase.from("group_messages").insert(row).select(GROUP_COLS).single();
  if (error && /group_messages_client|duplicate key/.test(error.message)) {
    // Sent before (a retry after a weak signal): return the saved one.
    ({ data, error } = await supabase.from("group_messages").select(GROUP_COLS).eq("sender_id", user.id).eq("client_id", clientId).single());
  }
  if (error || !data) return { ok: false, code: groupErrorCode(error?.message) };
  const saved = data as unknown as GroupMessage;
  if (saved.mentions?.length) tellMentioned(supabase, user.id, saved);
  return { ok: true, message: saved };
}

type Supa = Awaited<ReturnType<typeof requireUser>>["supabase"];

/**
 * A phone alert for each @mention (the in-app alert is made by the database). Members who turned the group off get
 * none. The alert never carries the message text: only who mentioned them and where.
 */
function tellMentioned(supabase: Supa, me: string, m: GroupMessage) {
  after(async () => {
    const [{ data: rows }, { data: g }, cards] = await Promise.all([
      supabase.from("group_members").select("user_id, notify").eq("group_id", m.group_id).in("user_id", m.mentions),
      supabase.from("community_groups").select("name").eq("id", m.group_id).maybeSingle(),
      memberCards(supabase, [me]),
    ]);
    const who = cards.get(me)?.name ?? "A FLAME PH member";
    const where = (g as { name?: string } | null)?.name ?? "a group";
    for (const r of (rows ?? []) as { user_id: string; notify: string }[]) {
      if (r.notify === "off") continue;
      try {
        await notify(r.user_id, "messages", {
          title: `${who} mentioned you in ${where}`.slice(0, 140), body: "Open FLAME PH to read it.",
          url: `${room(m.group_id)}#m-${m.id}`, inApp: false, tag: `group:${m.group_id}`,
        });
      } catch { /* an alert never fails the send */ }
    }
  });
}

/** One-tap actions from the group screen. Each returns a plain-word error code, or null when done. */
export async function groupAction(action: "edit" | "remove" | "react" | "hide" | "unhide" | "read", id: string, value?: string | null): Promise<string | null> {
  const { supabase } = await requireUser("/messages");
  if (!isUuid(id)) return "not_found";
  const call = action === "edit" ? supabase.rpc("edit_group_message", { p_message: id, p_body: String(value ?? "").slice(0, MESSAGE_MAX) })
    : action === "remove" ? supabase.rpc("remove_group_message", { p_message: id })
    : action === "react" ? supabase.rpc("react_group_message", { p_message: id, p_emoji: value || null })
    : action === "hide" ? supabase.rpc("hide_group_message", { p_message: id, p_hide: true })
    : action === "unhide" ? supabase.rpc("hide_group_message", { p_message: id, p_hide: false })
    : supabase.rpc("mark_group_read", { p_group: id });
  const { error } = await call;
  return error ? groupErrorCode(error.message) : null;
}

/** The group's settings and members screen (forms). */
export async function manageGroup(fd: FormData) {
  const id = s(fd.get("group_id"), 40);
  const { supabase } = await requireUser(info(id));
  if (!isUuid(id)) redirect("/messages");
  const what = s(fd.get("what"), 20);
  const user = s(fd.get("user_id"), 40);
  const done = back(fd, info(id));
  let res: { error: { message: string } | null } = { error: null };
  let note = "saved";
  switch (what) {
    case "approve": case "decline":
      if (!isUuid(user)) redirect(done);
      res = await supabase.rpc("decide_group_request", { p_group: id, p_user: user, p_approve: what === "approve" });
      note = what === "approve" ? "approved" : "declined";
      break;
    case "remove": case "block":
      if (!isUuid(user)) redirect(done);
      res = await supabase.rpc("remove_group_member", { p_group: id, p_user: user, p_block: what === "block" });
      note = what === "block" ? "blocked" : "removed";
      break;
    case "unblock":
      if (!isUuid(user)) redirect(done);
      res = await supabase.rpc("unblock_group_member", { p_group: id, p_user: user });
      break;
    case "make_admin": case "make_member":
      if (!isUuid(user)) redirect(done);
      res = await supabase.rpc("set_group_role", { p_group: id, p_user: user, p_admin: what === "make_admin" });
      break;
    case "invite_on": case "invite_off": case "invite_new":
      res = await supabase.rpc("set_group_invite", { p_group: id, p_on: what !== "invite_off", p_new_code: what === "invite_new" });
      note = what === "invite_off" ? "invite_off" : what === "invite_new" ? "invite_new" : "invite_on";
      break;
    case "notify": {
      const mode = s(fd.get("mode"), 10);
      if (!isNotifyMode(mode)) redirect(done);
      res = await supabase.rpc("set_group_notify", { p_group: id, p_mode: mode });
      break;
    }
    case "leave":
      res = await supabase.rpc("leave_group_chat", { p_group: id });
      if (!res.error) { revalidatePath("/messages"); redirect("/messages?v=groups&note=left"); }
      break;
    default:
      redirect(done);
  }
  if (res.error) redirect(withQ(done, "error", groupErrorCode(res.error.message)));
  if (what === "remove" || what === "block") sayRemoved(supabase, id, user);
  revalidatePath(info(id));
  revalidatePath("/messages");
  redirect(withQ(done, "note", note));
}

/**
 * Tell the removed person's open screen, so it clears and says why. (Realtime already stopped sending them new
 * messages, because it checks the same rules as the database; this only makes the screen say so.) Sent on the
 * group's private channel with the admin's own sign-in; the message holds only the removed member's id.
 */
function sayRemoved(supabase: Supa, group: string, user: string) {
  after(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      supabase.realtime.setAuth(data.session.access_token);
      const ch = supabase.channel(`group:${group}`, { config: { private: true } });
      await ch.httpSend("removed", { u: user });
      void supabase.removeChannel(ch);
    } catch { /* the screen also finds out on its next check */ }
  });
}

/** A chapter's leader (or an admin) opens the chapter's announcement channel. */
export async function openChapterChannel(fd: FormData) {
  const chapter = s(fd.get("chapter_id"), 40);
  const { supabase } = await requireUser("/messages");
  if (!isUuid(chapter)) redirect("/messages");
  const { data, error } = await supabase.rpc("open_chapter_channel", { p_chapter: chapter });
  if (error || !data) redirect(withQ(back(fd, "/messages"), "error", groupErrorCode(error?.message)));
  redirect(room(String(data)));
}
