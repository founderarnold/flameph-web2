import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email";
import { sendPush } from "@/lib/push";
import { ORG } from "@/lib/site";
import { mergePrefs, NOTIFY_TYPES, type NotifyType } from "@/lib/notification-prefs";
import { unsubscribeHeaders, unsubscribeUrl } from "@/lib/unsubscribe";

// One place that tells a member something happened: the in-app list (Workspace → Inbox), a push to their phone,
// and an email. Push and email follow the member's choices in Settings; every email has a working unsubscribe.
// Never throws. Runs on the server only (the in-app list can only be written with the server key).

const KIND: Record<NotifyType, "message" | "lead" | "quote" | "request" | "record" | "workshop" | "application" | "staff" | "site" | "reward"> = {
  messages: "message", leads: "lead", quotes: "quote", requests: "request", records: "record", workshops: "workshop", applications: "application", staff: "staff", sites: "site", rewards: "reward",
};
// Before the 0053 database update the in-app list only knows the older kinds; these two are saved as a general notice.
const OLD_KIND: Partial<Record<NotifyType, "notice">> = { applications: "notice", staff: "notice", rewards: "notice" };
// Applications, decisions and admin alerts stay on the phone's screen until opened, and ring even on battery saver.
const URGENT: Partial<Record<NotifyType, true>> = { leads: true, quotes: true, records: true, applications: true, staff: true };

export type Note = {
  title: string;
  body?: string;
  url: string;                                  // a path on flameph.org, e.g. /messages/…
  email?: { subject: string; text: string; replyTo?: string; to?: string[] };   // extra recipients, e.g. the listing's contact email
  inApp?: boolean;                              // default true; messages use the Messages unread count instead
  tag?: string;                                 // one alert per thing (e.g. "partner:<id>"): a newer one replaces the older
};

export async function notify(userId: string, type: NotifyType, note: Note): Promise<{ push: boolean; email: boolean }> {
  const admin = createAdminClient();
  if (!admin) return { push: false, email: false };
  try {
    const { data: row } = await admin.from("notification_prefs").select("*").eq("user_id", userId).maybeSingle();
    const prefs = mergePrefs(row);
    if (note.inApp !== false) {
      const row = { user_id: userId, kind: KIND[type], title: note.title.slice(0, 140), body: note.body?.slice(0, 300) ?? null, url: note.url.slice(0, 300) };
      const { error } = await admin.from("member_notifications").insert(row);
      if (error && OLD_KIND[type]) await admin.from("member_notifications").insert({ ...row, kind: OLD_KIND[type] });
    }
    let push = false, email = false;
    if (prefs[`${type}_push`]) {
      // The number on the app icon: unread notices in the Inbox (the page sets the exact total when it next opens).
      const { count } = await admin.from("member_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null);
      push = (await sendPush(userId, { title: note.title, body: note.body ?? "", url: note.url, tag: note.tag, urgent: URGENT[type], count: count ?? undefined })) > 0;
    }
    if (prefs[`${type}_email`] && note.email) {
      const { data: u } = await admin.auth.admin.getUserById(userId);
      const to = [...new Set([u.user?.email, ...(note.email.to ?? [])].filter(Boolean) as string[])];
      const off = unsubscribeUrl(userId, type);
      if (to.length) {
        email = await sendEmail({
          to, replyTo: note.email.replyTo, subject: note.email.subject, headers: unsubscribeHeaders(userId, type),
          text: `${note.email.text}\n\n—\nOpen in FLAME PH: ${ORG.url}${note.url}\nYou get this email for "${NOTIFY_TYPES[type].label}". ${off ? `Stop these emails: ${off}` : ""}\nChoose what we send you: ${ORG.url}/account/settings#notifications`,
        });
      }
    }
    return { push, email };
  } catch {
    return { push: false, email: false };
  }
}

/**
 * notify() after the answer has gone back to the member (speed, 22 Dec 2026: Add friend, messages, requests and quotes
 * waited for the other member's push and email, up to 6 trips to the database and mail server, before the screen
 * changed). The notice, push and email still go out; the member who pressed the button no longer waits for them.
 * `note` can be a function, so lookups only the notice needs (e.g. the sender's name) also run in the background.
 */
export function notifyLater(userId: string, type: NotifyType, note: Note | (() => Promise<Note>)) {
  after(async () => {
    try { await notify(userId, type, typeof note === "function" ? await note() : note); } catch { /* never fails the action */ }
  });
}
