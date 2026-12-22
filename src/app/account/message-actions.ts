"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { notify } from "@/lib/notify";
import { memberCards } from "@/lib/people";
import { createAdminClient } from "@/lib/supabase/server";
import { MESSAGE_MAX, isTopic, msgErrorCode } from "@/lib/messages";
import { storyCaption } from "@/lib/shared-stories";
import { storyReplyText } from "@/lib/stories";

// Member-to-member messages. Every rule is enforced by the database (0021); these only ask and send the member back.

const s = (v: FormDataEntryValue | null, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);

/** "Message" button on a member's page, a lead from a member, or a Friend: open (or start) the conversation. */
export async function startConversation(fd: FormData) {
  const { supabase, user } = await requireUser("/messages");
  const other = uuid(s(fd.get("member_id"), 40));
  if (!other || other === user.id) redirect(safeNext(s(fd.get("back")), "/messages"));
  const { data, error } = await supabase.rpc("start_conversation", { p_other: other });
  if (error || !data) redirect(`/messages?msg_error=${msgErrorCode(error?.message ?? "not_found")}`);
  // A starting point for the first message (owner, 14 Dec 2026): an inquiry or an order. The member can change it.
  const topic = s(fd.get("topic"), 20);
  redirect(`/messages/${data}${isTopic(topic) ? `?topic=${topic}` : ""}#write`);
}

type Supa = Awaited<ReturnType<typeof requireUser>>["supabase"];

/**
 * Tell the other member about a new message (push and email, as they chose in Settings), after the sender's screen
 * has updated. One email per unread run: only when this is the first message they haven't seen yet.
 * The message text goes into the alert only if the receiver turned on "Show message text in alerts" (0066); otherwise
 * a lock screen or a shared inbox shows only who wrote.
 */
function tellOther(supabase: Supa, me: string, conv: string, body: string) {
  after(async () => {
    const { data: c } = await supabase.from("conversations").select("member_a, member_b, a_read_at, b_read_at").eq("id", conv).maybeSingle();
    if (!c) return;
    const other = c.member_a === me ? c.member_b : c.member_a;
    const theirRead = c.member_a === me ? c.b_read_at : c.a_read_at;
    const admin = createAdminClient();
    let firstUnread = true;
    let showText = false;
    if (admin) {
      let q = admin.from("direct_messages").select("id", { count: "exact", head: true }).eq("conversation_id", conv).eq("sender_id", me);
      if (theirRead) q = q.gt("created_at", theirRead);
      const [{ count }, { data: pref }] = await Promise.all([q, admin.from("notification_prefs").select("messages_preview").eq("user_id", other).maybeSingle()]);
      firstUnread = (count ?? 1) <= 1;
      showText = (pref as { messages_preview?: boolean } | null)?.messages_preview === true;
    }
    const name = (await memberCards(supabase, [me])).get(me)?.name ?? "A FLAME PH member";
    const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;
    await notify(other, "messages", {
      title: `New message from ${name}`, body: showText ? preview : "Open FLAME PH to read it.", url: `/messages/${conv}`, inApp: false, tag: `conv:${conv}`,
      email: firstUnread ? {
        subject: `${name} sent you a message on FLAME PH`,
        text: showText
          ? `${name} sent you a message:\n\n"${preview}"\n\nReply in FLAME PH. For your safety, the sender's email isn't shared; reply inside FLAME PH.`
          : `${name} sent you a message on FLAME PH. Open Messages to read and reply.\n\nTo see the message text in emails and phone alerts, turn on "Show message text in alerts" in Settings.`,
      } : undefined,
    });
  });
}

export type LiveMessage = { id: string; sender_id: string; body: string; created_at: string; hidden_at: string | null; client_id: string | null };
export type LiveSendResult = { ok: true; message: LiveMessage } | { ok: false; code: string };
const COLS = "id, sender_id, body, created_at, hidden_at, client_id";

/**
 * Send from the live chat screen (no page reload). `clientId` is made by the phone once per message: sending it again
 * after a weak signal or a double tap returns the message already saved instead of making a second one (0066).
 */
export async function sendMessageLive(conversationId: string, text: string, clientId: string): Promise<LiveSendResult> {
  const { supabase, user } = await requireUser("/messages");
  const conv = uuid(String(conversationId ?? ""));
  const cid = uuid(String(clientId ?? ""));
  if (!conv || !cid) return { ok: false, code: "not_found" };
  const body = String(text ?? "").trim().slice(0, MESSAGE_MAX);
  if (!body) return { ok: false, code: "empty" };
  const { data, error } = await supabase.from("direct_messages").insert({ conversation_id: conv, body, client_id: cid }).select(COLS).single();
  if (error) {
    // Already saved on an earlier try: hand back that message.
    if (error.code === "23505") {
      const { data: same } = await supabase.from("direct_messages").select(COLS).eq("sender_id", user.id).eq("client_id", cid).maybeSingle();
      if (same) return { ok: true, message: same as LiveMessage };
    }
    return { ok: false, code: msgErrorCode(error.message) };
  }
  tellOther(supabase, user.id, conv, body);
  return { ok: true, message: data as LiveMessage };
}

/** Send one message from the plain form (works before the page's script loads, or without it). */
export async function sendMessage(fd: FormData) {
  const { supabase, user } = await requireUser("/messages");
  const conv = uuid(s(fd.get("conversation_id"), 40));
  if (!conv) redirect("/messages");
  const body = s(fd.get("body"), MESSAGE_MAX);
  if (!body) redirect(`/messages/${conv}?error=empty#write`);
  const { error } = await supabase.from("direct_messages").insert({ conversation_id: conv, body });
  if (error) redirect(`/messages/${conv}?error=${msgErrorCode(error.message)}#write`);
  tellOther(supabase, user.id, conv, body);
  revalidatePath("/messages", "layout");
  redirect(`/messages/${conv}#latest`);
}

/**
 * "Hide" on a chat from another site in /messages (0067). Only hides it from this list; the chat stays on its own site,
 * and it shows here again when a new message arrives there. Row level security lets members change only their own rows.
 */
export async function hideLinkedThread(fd: FormData) {
  const { supabase, user } = await requireUser("/messages");
  const id = uuid(s(fd.get("id"), 40));
  if (id) await supabase.from("linked_threads").update({ hidden_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
  revalidatePath("/messages");
}

/**
 * Reply to a member's story from the full-screen viewer (owner, 22 Dec 2026): opens (or starts) the chat with the
 * story's author and sends the reply there, with a line saying which story it answers. The database checks the rules
 * (blocked members, message limits) as for any message. The member stays in the viewer.
 */
export async function replyToStory(postId: string, text: string): Promise<{ ok: boolean; code?: string }> {
  const { supabase, user } = await requireUser("/home");
  const id = uuid(String(postId ?? "").slice(0, 40));
  const said = String(text ?? "").trim().slice(0, 500);
  if (!id || !said) return { ok: false, code: "empty" };
  const { data: post } = await supabase.from("feed_posts").select("author_id, body").eq("id", id).eq("status", "published").maybeSingle();
  if (!post || post.author_id === user.id) return { ok: false, code: "not_found" };
  const { data: conv, error } = await supabase.rpc("start_conversation", { p_other: post.author_id });
  if (error || !conv) return { ok: false, code: msgErrorCode(error?.message ?? "not_found") };
  const body = storyReplyText(said, storyCaption(post.body), id).slice(0, MESSAGE_MAX);
  const { error: sent } = await supabase.from("direct_messages").insert({ conversation_id: conv, body });
  if (sent) return { ok: false, code: msgErrorCode(sent.message) };
  tellOther(supabase, user.id, conv as string, body);
  revalidatePath("/messages", "layout");
  return { ok: true };
}
