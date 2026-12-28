"use server";
import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { chatModes, isPilotSite, modesFromForm, paidRulesReady } from "@/lib/chat-switches";

// Admin > Chat launch (0073). Founder and admins only. Every change is written to the audit log with the value before.
// These read and write the switch row and the pilot roster (with the server key, like every admin screen); they never
// read anybody's chats.

/** Save the chat switches. Takes effect on the next chat page a member opens (no redeploy). */
export async function saveChatSwitches(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const { data: before } = await ctx.db.from("settings").select("value").eq("key", "chat_switches").maybeSingle();
  // Video and group calls can be saved as Pilot or Paid members only once database update 0080 is live.
  const { data: rules } = await ctx.db.from("settings").select("value").eq("key", "paid_call_rules").maybeSingle();
  const paidReady = paidRulesReady({ paid_call_rules: rules?.value });
  const value = modesFromForm((n) => fd.get(n), chatModes(before?.value, paidReady), paidReady);
  const { error } = await ctx.db.from("settings").upsert({ key: "chat_switches", value, is_public: true, updated_at: new Date().toISOString() });
  if (error) redirect("/admin/chat-launch?saved=error#switches");
  await ctx.audit("chat_switches", "settings", "chat_switches", { before: before?.value ?? null, after: value });
  revalidateTag("settings");
  redirect("/admin/chat-launch?saved=1#switches");
}

/** "Turn everything back to today": every phase for everyone, measuring off. One tap, for a bad day. */
export async function resetChatSwitches() {
  const ctx = await adminContext(["super_admin", "admin"]);
  const { data: before } = await ctx.db.from("settings").select("value").eq("key", "chat_switches").maybeSingle();
  const value = { version: 1, ...chatModes(null) };
  await ctx.db.from("settings").upsert({ key: "chat_switches", value, is_public: true, updated_at: new Date().toISOString() });
  await ctx.audit("chat_switches_reset", "settings", "chat_switches", { before: before?.value ?? null, after: value });
  revalidateTag("settings");
  redirect("/admin/chat-launch?saved=reset#switches");
}

const MEMBER_CODE = /^[A-Za-z0-9-]{4,40}$/;

/** Add one person to the pilot, by their email or FLAME PH member code. */
export async function addPilotMember(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const who = String(fd.get("who") ?? "").trim().slice(0, 200);
  // Picked from the member list (one tap): the member's id, checked against the members table below.
  const pick = String(fd.get("pick") ?? "");
  const site = fd.get("site");
  const place = String(fd.get("place") ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const back = pick ? "&from=list#picker" : "#roster";
  if ((!who && !pick) || !isPilotSite(site) || place.length < 2) redirect(`/admin/chat-launch?roster=missing${back}`);
  let userId: string | null = null;
  if (pick) {
    if (/^[0-9a-f-]{36}$/i.test(pick)) {
      const { data } = await ctx.db.from("profiles").select("id").eq("id", pick).maybeSingle();
      userId = (data?.id as string | undefined) ?? null;
    }
  } else if (who.includes("@")) {
    // Same lookup as Admin > Members (first 1,000 accounts per page, up to 10 pages).
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data } = await ctx.db.auth.admin.listUsers({ page, perPage: 1000 });
      const list = data?.users ?? [];
      userId = list.find((u) => (u.email ?? "").toLowerCase() === who.toLowerCase())?.id ?? null;
      if (list.length < 1000) break;
    }
  } else if (MEMBER_CODE.test(who)) {
    const { data } = await ctx.db.from("profiles").select("id").eq("member_code", who).maybeSingle();
    userId = (data?.id as string | undefined) ?? null;
  }
  if (!userId) redirect(`/admin/chat-launch?roster=not_found${back}`);
  const { error } = await ctx.db.from("chat_pilot_members").upsert({ user_id: userId, site, place, added_by: ctx.user.id, added_at: new Date().toISOString(), removed_at: null });
  if (error) redirect(`/admin/chat-launch?roster=error${back}`);
  await ctx.audit("chat_pilot_add", "chat_pilot_members", userId, { site, place, from_list: Boolean(pick) });
  redirect(`/admin/chat-launch?roster=added${back}`);
}

/** Take one person out of the pilot. Their row stays (marked removed) so the pilot numbers still add up. */
export async function removePilotMember(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/chat-launch#roster");
  await ctx.db.from("chat_pilot_members").update({ removed_at: new Date().toISOString() }).eq("user_id", id).is("removed_at", null);
  await ctx.audit("chat_pilot_remove", "chat_pilot_members", id, null);
  redirect("/admin/chat-launch?roster=removed#roster");
}

/** Call helper (Phase 7 Step 7): the owner's hard monthly cap in pesos. 0 = never use the helper. */
export async function saveRelayCap(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const raw = String(fd.get("cap_php") ?? "").replace(/[₱,\s]/g, "");
  const cap = Number(raw);
  // Step 8: every change says why (saved in the audit log with who changed it).
  const why = String(fd.get("why") ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw) || !Number.isFinite(cap) || cap < 0 || cap > 100000) redirect("/admin/chat-launch?cap=bad#helper");
  if (why.length < 5) redirect("/admin/chat-launch?cap=why#helper");
  const { data: before } = await ctx.db.from("settings").select("value").eq("key", "call_relay_cap").maybeSingle();
  if (!before) redirect("/admin/chat-launch?cap=needs0077#helper");
  const value = { ...(before.value as Record<string, unknown>), cap_php: cap };
  const { error } = await ctx.db.from("settings").update({ value, updated_at: new Date().toISOString() }).eq("key", "call_relay_cap");
  if (error) redirect("/admin/chat-launch?cap=error#helper");
  await ctx.audit("call_relay_cap", "settings", "call_relay_cap", { before: before.value, after: value, why });
  redirect("/admin/chat-launch?cap=saved#helper");
}
