import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { notify, type Note } from "@/lib/notify";
import { canMessageMembers } from "@/lib/workshops-server";
import { alertFlags, type AlertFlags } from "@/lib/phone-alerts";
import { mergePrefs } from "@/lib/notification-prefs";
import { sendEmail } from "@/lib/email";
import { sendPush } from "@/lib/push";

// Phone alerts for the team and for applicants (owner request, 14 Dec 2026). See src/lib/phone-alerts.ts for the rules.
// Both switches are OFF until the owner turns them on in Admin > Settings > Phone alerts. Never throws.

export type AlertMode = "preview" | "test" | "sent" | "skipped";

export async function alertSwitches(): Promise<AlertFlags> {
  const admin = createAdminClient();
  if (!admin) return alertFlags(null);
  const { data } = await admin.from("settings").select("value").eq("key", "phone_alerts").maybeSingle();
  return alertFlags(data?.value);
}

/** Founder and admins: the people who review applications in Admin. */
export async function staffIds(): Promise<string[]> {
  const admin = createAdminClient();
  if (!admin) return [];
  const { data } = await admin.from("roles").select("user_id, role").in("role", ["super_admin", "admin"]);
  // The founder first: whoever writes to the team reaches the first person on this list.
  return [...new Set((data ?? []).sort((a, b) => Number(b.role === "super_admin") - Number(a.role === "super_admin")).map((r) => String(r.user_id)))];
}

/**
 * Something new for the team to review. With the "staff" switch ON, every admin (except the person who caused it) gets
 * an Inbox notice and a phone alert, following their own "Admin alerts" choices. OFF: nobody is alerted (the usual
 * email to the FLAME PH inbox is sent by the caller, as before).
 */
export async function alertStaff(note: Omit<Note, "email" | "inApp">, actorId?: string | null): Promise<AlertMode> {
  try {
    if (!canMessageMembers()) { console.info(`[alerts] preview copy: admin alert "${note.title}" not sent`); return "preview"; }
    if (!(await alertSwitches()).staff) return "skipped";
    const ids = (await staffIds()).filter((id) => id !== actorId);
    for (const id of ids) await notify(id, "staff", note);
    return ids.length ? "sent" : "skipped";
  } catch { return "skipped"; }
}

/**
 * The team decided on a member's application. With the "applicants" switch ON, the member gets an Inbox notice, a phone
 * alert and an email, following their own "My applications" choices. OFF: the admin who pressed the button gets a
 * "[TEST]" copy in their own Inbox and phone instead, so the wording can be checked safely.
 */
export async function alertApplicant(userId: string, note: Note, actorId: string | null): Promise<AlertMode> {
  try {
    if (!canMessageMembers()) { console.info(`[alerts] preview copy: applicant alert "${note.title}" not sent`); return "preview"; }
    if ((await alertSwitches()).applicants) { await notify(userId, "applications", note); return "sent"; }
    if (!actorId) return "skipped";
    await notify(actorId, "applications", { title: `[TEST] ${note.title}`.slice(0, 140), body: `Test only, not sent to the applicant. ${note.body ?? ""}`.slice(0, 300), url: note.url, tag: note.tag });
    return "test";
  } catch { return "skipped"; }
}

/** The same news for someone who applied without an account: an email, and only with the "applicants" switch ON. */
export async function emailApplicant(to: string | null, subject: string, text: string): Promise<AlertMode> {
  try {
    if (!to) return "skipped";
    if (!canMessageMembers()) return "preview";
    if (!(await alertSwitches()).applicants) return "skipped";
    return (await sendEmail({ to, subject, text })) ? "sent" : "skipped";
  } catch { return "skipped"; }
}

/**
 * A phone alert only, for places that already save their own Inbox notice and email (partner applications and offers).
 * Sent only with the "applicants" switch ON and the member's own "My applications" phone choice ON.
 */
export async function pushApplicant(userId: string, msg: { title: string; body: string; url: string; tag?: string }): Promise<boolean> {
  try {
    if (!canMessageMembers() || !(await alertSwitches()).applicants) return false;
    const admin = createAdminClient();
    if (!admin) return false;
    const { data: row } = await admin.from("notification_prefs").select("*").eq("user_id", userId).maybeSingle();
    if (!mergePrefs(row).applications_push) return false;
    return (await sendPush(userId, { ...msg, urgent: true })) > 0;
  } catch { return false; }
}
