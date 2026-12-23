import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notify } from "@/lib/notify";
import { memberCards } from "@/lib/people";

/**
 * The phone alert and email for a story reply sent from another FLAME PH site (0072). The same rules as a reply on
 * flameph.org (tellOther in src/app/account/message-actions.ts): one email per unread run, no alert for a chat the
 * receiver muted, and the message text only if the receiver turned on "Show message text in alerts".
 * Reads only the chat's members, read times and counts, never other messages. Never throws.
 */
export async function alertStoryReply(admin: SupabaseClient, me: string, conv: string, body: string): Promise<void> {
  try {
    const { data: c } = await admin.from("conversations").select("member_a, member_b, a_read_at, b_read_at").eq("id", conv).maybeSingle();
    if (!c) return;
    const other = c.member_a === me ? c.member_b : c.member_a;
    const theirRead = c.member_a === me ? c.b_read_at : c.a_read_at;
    let q = admin.from("direct_messages").select("id", { count: "exact", head: true }).eq("conversation_id", conv).eq("sender_id", me);
    if (theirRead) q = q.gt("created_at", theirRead);
    const [{ count }, { data: pref }, muted] = await Promise.all([
      q, admin.from("notification_prefs").select("messages_preview").eq("user_id", other).maybeSingle(),
      admin.from("conversation_settings").select("muted").eq("conversation_id", conv).eq("user_id", other).maybeSingle(),
    ]);
    if ((muted.data as { muted?: boolean } | null)?.muted) return;
    const firstUnread = (count ?? 1) <= 1;
    const showText = (pref as { messages_preview?: boolean } | null)?.messages_preview === true;
    const name = (await memberCards(admin, [me])).get(me)?.name ?? "A FLAME PH member";
    const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;
    await notify(other, "messages", {
      title: `New message from ${name}`, body: showText ? preview : "Open FLAME PH to read it.", url: `/messages/${conv}`, inApp: false, tag: `conv:${conv}`,
      email: firstUnread ? {
        subject: `${name} replied to your story on FLAME PH`,
        text: showText
          ? `${name} replied to your story:\n\n"${preview}"\n\nReply in FLAME PH. For your safety, the sender's email isn't shared; reply inside FLAME PH.`
          : `${name} replied to your story on FLAME PH. Open Messages to read and reply.\n\nTo see the message text in emails and phone alerts, turn on "Show message text in alerts" in Settings.`,
      } : undefined,
    });
  } catch {
    // An alert that fails never undoes the reply: it is already in Messages.
  }
}
