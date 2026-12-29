"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { notify } from "@/lib/notify";
import { memberCards } from "@/lib/people";
import { createAdminClient } from "@/lib/supabase/server";
import { LIVE_COLS, LIVE_COLS_V3 as COLS_V3, MESSAGE_MAX, isTopic, msgErrorCode } from "@/lib/messages";
import type { Attachment, AttachmentKind } from "@/lib/chat-media";
import { storyCaption } from "@/lib/shared-stories";
import { storyReplyText } from "@/lib/stories";
import { friendToThank } from "@/lib/invited-friends";
import { POINTS } from "@/lib/growth";
import { thankYouText } from "@/lib/share-kit";
import { ORG } from "@/lib/site";
import { PROPERTIES_PATH, QUESTION_MAX, inquiryText, propertyPath } from "@/lib/properties";
import { getPartner, propertyByCode } from "@/lib/properties-server";
import { staffIds } from "@/lib/alerts-server";
import { getRealEstateAdminSection } from "@/lib/real-estate-admin";
import { whoAnswers } from "@/lib/property-chat-server";
import { findReferrer, recordReferral } from "@/lib/property-referral-server";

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
  // "*" below: the business chat columns (0071) are read when the database has them.
  after(async () => {
    const { data: c } = await supabase.from("conversations").select("*").eq("id", conv).maybeSingle();
    if (!c) return;
    // A business chat (0071): the customer's message goes to whoever handles it (or the owner); a reply from anyone on
    // the team goes to the customer, from the business's name.
    const biz = (c as { business_id?: string | null; customer_id?: string | null; assigned_to?: string | null });
    const teamChat = Boolean(biz.business_id && biz.customer_id);
    const owner = teamChat ? (c.member_a === biz.customer_id ? c.member_b : c.member_a) : null;
    const other = !teamChat ? (c.member_a === me ? c.member_b : c.member_a)
      : me === biz.customer_id ? (biz.assigned_to ?? owner) : biz.customer_id!;
    if (!other || other === me) return;
    const customerSide = teamChat ? (c.member_a === biz.customer_id ? "a" : "b") : null;
    const theirRead = !teamChat ? (c.member_a === me ? c.b_read_at : c.a_read_at)
      : me === biz.customer_id ? (customerSide === "a" ? c.b_read_at : c.a_read_at) : (customerSide === "a" ? c.a_read_at : c.b_read_at);
    const admin = createAdminClient();
    let firstUnread = true;
    let showText = false;
    if (admin) {
      let q = admin.from("direct_messages").select("id", { count: "exact", head: true }).eq("conversation_id", conv).eq("sender_id", me);
      if (theirRead) q = q.gt("created_at", theirRead);
      const [{ count }, { data: pref }, muted] = await Promise.all([
        q, admin.from("notification_prefs").select("messages_preview").eq("user_id", other).maybeSingle(),
        // A chat the receiver muted (0068) sends no push or email; it still shows in Messages. Before 0068: not muted.
        admin.from("conversation_settings").select("muted").eq("conversation_id", conv).eq("user_id", other).maybeSingle(),
      ]);
      if ((muted.data as { muted?: boolean } | null)?.muted) return;
      firstUnread = (count ?? 1) <= 1;
      showText = (pref as { messages_preview?: boolean } | null)?.messages_preview === true;
    }
    let name = (await memberCards(supabase, [me])).get(me)?.name ?? "A FLAME PH member";
    let url = `/messages/${conv}`;
    if (teamChat) {
      // Only the business's name is read here (no messages): the team's page may not be public yet.
      const { data: b } = admin ? await admin.from("businesses").select("name").eq("id", biz.business_id!).maybeSingle() : { data: null };
      const bizName = (b as { name?: string } | null)?.name ?? "the business";
      if (me === biz.customer_id) { name = `${name} (for ${bizName})`; url = `/messages/team/${conv}`; }
      else name = bizName;
    }
    const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;
    await notify(other, "messages", {
      title: `New message from ${name}`, body: showText ? preview : "Open FLAME PH to read it.", url, inApp: false, tag: `conv:${conv}`,
      email: firstUnread ? {
        subject: `${name} sent you a message on FLAME PH`,
        text: showText
          ? `${name} sent you a message:\n\n"${preview}"\n\nReply in FLAME PH. For your safety, the sender's email isn't shared; reply inside FLAME PH.`
          : `${name} sent you a message on FLAME PH. Open Messages to read and reply.\n\nTo see the message text in emails and phone alerts, turn on "Show message text in alerts" in Settings.`,
      } : undefined,
    });
  });
}

export type LiveMessage = {
  id: string; sender_id: string; body: string; created_at: string; hidden_at: string | null; client_id: string | null;
  // Phase 3 (0068). Missing before that database update.
  reply_to?: string | null; edited_at?: string | null; removed_at?: string | null;
  attachment_path?: string | null; attachment_kind?: AttachmentKind | null; attachment_name?: string | null;
  attachment_size?: number | null; attachment_seconds?: number | null;
};
export type LiveSendResult = { ok: true; message: LiveMessage } | { ok: false; code: string };
const COLS = LIVE_COLS;

/** A reply and/or one file to send with the text (0068). The database checks both again. */
export type SendExtra = { replyTo?: string | null; attachment?: Attachment | null };

/**
 * Send from the live chat screen (no page reload). `clientId` is made by the phone once per message: sending it again
 * after a weak signal or a double tap returns the message already saved instead of making a second one (0066).
 * `comforts` is true once 0068 is on the database: then replies, files and the extra columns are used.
 */
export async function sendMessageLive(conversationId: string, text: string, clientId: string, extra?: SendExtra | null, comforts = false): Promise<LiveSendResult> {
  const { supabase, user } = await requireUser("/messages");
  const conv = uuid(String(conversationId ?? ""));
  const cid = uuid(String(clientId ?? ""));
  if (!conv || !cid) return { ok: false, code: "not_found" };
  const body = String(text ?? "").trim().slice(0, MESSAGE_MAX);
  if (!body) return { ok: false, code: "empty" };
  const row: Record<string, unknown> = { conversation_id: conv, body, client_id: cid };
  const reply = extra?.replyTo ? uuid(String(extra.replyTo)) : null;
  const a = extra?.attachment ?? null;
  if (comforts) {
    if (reply) row.reply_to = reply;
    if (a) {
      if (typeof a.path !== "string" || !a.path.startsWith(`${conv}/${user.id}/`) || !["image", "pdf", "voice"].includes(a.kind)) return { ok: false, code: "attachment_missing" };
      Object.assign(row, {
        attachment_path: a.path, attachment_kind: a.kind,
        attachment_name: a.kind === "pdf" && a.name ? String(a.name).slice(0, 120) : null,
        attachment_seconds: a.kind === "voice" && Number.isFinite(a.seconds) ? Math.max(0, Math.min(300, Math.round(Number(a.seconds)))) : null,
      });
    }
  } else if (reply || a) {
    return { ok: false, code: "unavailable" };
  }
  const cols = comforts ? COLS_V3 : COLS;
  const { data, error } = await supabase.from("direct_messages").insert(row).select(cols).single();
  if (error) {
    // Already saved on an earlier try: hand back that message.
    if (error.code === "23505") {
      const { data: same } = await supabase.from("direct_messages").select(cols).eq("sender_id", user.id).eq("client_id", cid).maybeSingle();
      if (same) return { ok: true, message: same as unknown as LiveMessage };
    }
    return { ok: false, code: msgErrorCode(error.message) };
  }
  tellOther(supabase, user.id, conv, body);
  return { ok: true, message: data as unknown as LiveMessage };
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

/** Pin, mute, archive or accept a FLAME PH chat (0068). Only the member's own switch changes; the other member isn't told. */
export async function setConversationSetting(fd: FormData) {
  const { supabase } = await requireUser("/messages");
  const id = uuid(s(fd.get("id"), 40));
  const what = s(fd.get("what"), 12);
  const back = safeNext(s(fd.get("back")), "/messages");
  if (id && ["pin", "unpin", "mute", "unmute", "archive", "unarchive", "accept"].includes(what)) {
    const { error } = await supabase.rpc("set_conversation_setting", { p_conversation: id, p_what: what });
    if (error) redirect(`/messages?msg_error=${msgErrorCode(error.message)}`);
  }
  revalidatePath("/messages", "layout");
  redirect(back);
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
  // No revalidatePath here (owner, 22 Dec 2026: the quick replies felt "not clickable"): in a Server Action it makes
  // Next.js rebuild the whole page the member is on (Home: about 20 database reads) before the reply can say "Sent".
  // Messages pages are read fresh on every visit (signed-in, dynamic), so nothing there is stale.
  return { ok: true };
}

/**
 * "Send thank you message" on My links (owner, 28 Dec 2026): one ready message to a friend who joined with the member's
 * own link. The text is fixed here, so the button can't send anything else, and the database keeps it to one per friend
 * (its message ID never changes). The usual chat rules apply: blocked members, limits, message requests.
 */
export async function sendThanks(key: string): Promise<{ ok: true; chat: string } | { ok: false; code: string }> {
  const { supabase, user } = await requireUser("/account/links");
  const id = uuid(String(key ?? "").slice(0, 40));
  const friend = id ? await friendToThank(user.id, id) : null;
  if (!id || !friend) return { ok: false, code: "not_available" };
  const { data: conv, error } = await supabase.rpc("start_conversation", { p_other: friend });
  if (error || typeof conv !== "string") return { ok: false, code: msgErrorCode(error?.message ?? "not_found") };
  const body = thankYouText(POINTS.referral);
  const { error: sent } = await supabase.from("direct_messages").insert({ conversation_id: conv, body, client_id: id });
  if (sent?.code === "23505") return { ok: true, chat: conv };
  if (sent) return { ok: false, code: msgErrorCode(sent.message) };
  tellOther(supabase, user.id, conv, body);
  return { ok: true, chat: conv };
}

/**
 * "Inquire in chat" on a property page (0083): opens the member's chat with the Mapiles Realty business and sends their
 * question with the property's number and link. `clientId` is made once per message, so a double tap sends it once.
 * New accounts can't send links on their first day; their question goes without the link, and still names the property.
 */
export async function askAboutProperty(code: string, question: string, clientId: string, by?: string): Promise<{ ok: true; chat: string } | { ok: false; code: string }> {
  const p = await propertyByCode(String(code ?? "").slice(0, 12));
  const { supabase, user } = await requireUser(p ? `${propertyPath(p.code)}#ask` : PROPERTIES_PATH);
  const cid = uuid(String(clientId ?? "").slice(0, 40));
  const text = String(question ?? "").trim().slice(0, QUESTION_MAX);
  const admin = createAdminClient();
  if (!p || p.status !== "live" || !cid || !admin) return { ok: false, code: "not_found" };
  if (!text) return { ok: false, code: "empty" };
  // The partner whose link this visitor opened answers first, then whoever posted the property.
  const from = by ? await findReferrer(admin, by) : null;
  const line = [...(from ? [{ kind: "partner" as const, id: from.id }] : []), ...await whoAnswers(admin, p)];
  let conv: string | null = null, why = "not_found", mine = false;
  for (const to of line) {
    if (to.id === user.id) { mine = true; continue; }
    const { data, error } = to.kind === "business" ? await supabase.rpc("start_business_chat", { p_business: to.id }) : await supabase.rpc("start_conversation", { p_other: to.id });
    if (!error && typeof data === "string") { conv = data; break; }
    if (/own_business/.test(error?.message ?? "")) { mine = true; continue; }
    why = msgErrorCode(error?.message ?? "not_found");
    // The asker's own limits stop here. Anything else (blocked, account closed): the next person in line answers.
    if (/moderator_mute|not_active_member|new_conversation_limit/.test(error?.message ?? "")) break;
  }
  if (!conv) return { ok: false, code: mine && why === "not_found" ? "own_business" : why };
  const send = (body: string) => supabase.from("direct_messages").insert({ conversation_id: conv, body, client_id: cid });
  let body = inquiryText(text, p, `${ORG.url}${propertyPath(p.code)}`);
  let { error: sent } = await send(body);
  if (sent?.message.includes("new_account_links")) {
    body = inquiryText(text, p);
    ({ error: sent } = await send(body));
  }
  if (sent?.code === "23505") return { ok: true, chat: conv };
  if (sent) return { ok: false, code: msgErrorCode(sent.message) };
  tellOther(supabase, user.id, conv, body);
  // Came from a partner's link (0084): record who introduced this member. One row per member and property.
  if (from && from.id !== user.id) {
    const { data: me } = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    await recordReferral(admin, { referrer: from.id, source: "chat", client: user.id, property: p.code, clientName: me?.full_name });
  }
  return { ok: true, chat: conv };
}

/**
 * "Message the team" on My real estate requests (owner, 29 Dec 2026). Goes to the Mapiles business page when one is
 * chosen in the broker details, else to the founder or an admin. The row is read with the member's own login, so nobody
 * can write about someone else's application.
 */
export async function askAboutRequest(section: string, id: string, text: string, clientId: string): Promise<{ ok: true; chat: string } | { ok: false; code: string }> {
  const { supabase, user } = await requireUser("/account/property-requests");
  const config = getRealEstateAdminSection(String(section ?? "")), row = uuid(String(id ?? "").slice(0, 40)), cid = uuid(String(clientId ?? "").slice(0, 40));
  const said = String(text ?? "").trim().slice(0, QUESTION_MAX);
  if (!config || !row || !cid) return { ok: false, code: "not_found" };
  if (!said) return { ok: false, code: "empty" };
  const { data: mine } = await supabase.from(config.table).select("reference_number").eq("id", row).eq("user_id", user.id).maybeSingle();
  if (!mine) return { ok: false, code: "not_found" };
  const [partner, staff] = await Promise.all([getPartner(), staffIds()]);
  let conv: string | null = null, why = "not_found";
  for (const to of [...(partner.business_id ? [{ business: partner.business_id }] : []), ...staff.filter((s) => s !== user.id).map((member) => ({ member }))]) {
    const { data, error } = "business" in to ? await supabase.rpc("start_business_chat", { p_business: to.business }) : await supabase.rpc("start_conversation", { p_other: to.member });
    if (!error && typeof data === "string") { conv = data; break; }
    if (/own_business/.test(error?.message ?? "")) continue;
    why = msgErrorCode(error?.message ?? "not_found");
    // The member's own limits stop here. Anything else: the next person answers.
    if (/moderator_mute|not_active_member|new_conversation_limit/.test(error?.message ?? "")) break;
  }
  if (!conv) return { ok: false, code: why };
  const body = `About ${mine.reference_number}: ${said}`;
  const { error: sent } = await supabase.from("direct_messages").insert({ conversation_id: conv, body, client_id: cid });
  if (sent?.code === "23505") return { ok: true, chat: conv };
  if (sent) return { ok: false, code: msgErrorCode(sent.message) };
  tellOther(supabase, user.id, conv, body);
  return { ok: true, chat: conv };
}
