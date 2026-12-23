"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { notify } from "@/lib/notify";
import { memberCards } from "@/lib/people";
import { msgErrorCode } from "@/lib/messages";
import { AUTO_MAX, DAYS, FOLLOW_UP_NOTE_MAX, NOTE_MAX, cleanHours, cleanLabel, teamErrorCode, type Day } from "@/lib/team-inbox";

// Team inbox (0071). Every rule is checked by the database functions; these only ask, then send the member back with
// a plain-word note or error. All calls run as the signed-in member (never the service role).

const s = (v: FormDataEntryValue | null, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const withParam = (path: string, key: string, value: string) => {
  const [base, hash] = path.split("#");
  return `${base}${base.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}${hash ? `#${hash}` : ""}`;
};
const back = (fd: FormData, fallback: string) => safeNext(s(fd.get("back")), fallback);
function done(path: string, note: string): never {
  revalidatePath("/messages", "layout");
  redirect(withParam(path, "note", note));
}
function failed(path: string, message?: string | null): never {
  redirect(withParam(path, "team_error", teamErrorCode(message)));
}

/** "Chat with this business" on a business page: open (or start) the customer's business chat. */
export async function startBusinessChat(fd: FormData) {
  const biz = uuid(s(fd.get("business_id"), 40));
  const from = back(fd, "/directory");
  const { supabase } = await requireUser(from);
  if (!biz) redirect(from);
  const { data, error } = await supabase.rpc("start_business_chat", { p_business: biz });
  if (error || !data) {
    const code = teamErrorCode(error?.message);
    // Before 0071, or for your own business: the page says why.
    redirect(withParam(from, "team_error", code === "failed" ? msgErrorCode(error?.message) : code));
  }
  redirect(`/messages/${data}#write`);
}

/** "Answer in Team inbox" on a lead from a signed-in member. */
export async function openLeadChat(fd: FormData) {
  const { supabase } = await requireUser("/account/inquiries");
  const id = uuid(s(fd.get("inquiry_id"), 40));
  if (!id) redirect("/account/inquiries");
  const { data, error } = await supabase.rpc("open_business_chat_for_lead", { p_inquiry: id });
  if (error || !data) failed("/account/inquiries", error?.message);
  redirect(`/messages/team/${data}#write`);
}

/** Take, take over, hand over or unassign. `to` is a member id, "me" or "none". */
export async function assignChat(fd: FormData) {
  const { supabase, user } = await requireUser("/messages/team");
  const id = uuid(s(fd.get("id"), 40));
  if (!id) redirect("/messages/team");
  const here = `/messages/team/${id}`;
  const raw = s(fd.get("to"), 40);
  const to = raw === "me" ? user.id : raw === "none" ? null : uuid(raw);
  if (raw !== "none" && !to) redirect(here);
  const { error } = await supabase.rpc("assign_business_chat", { p_conversation: id, p_to: to });
  if (error) failed(here, error.message);
  if (to && to !== user.id) tellAssignee(supabase, user.id, id, to);
  done(`${here}#write`, "assigned");
}

type Supa = Awaited<ReturnType<typeof requireUser>>["supabase"];
/** Tell a teammate a chat was handed to them (push and in-app, as they chose for messages). No message text. */
function tellAssignee(supabase: Supa, me: string, conv: string, to: string) {
  after(async () => {
    const name = (await memberCards(supabase, [me])).get(me)?.name ?? "A teammate";
    await notify(to, "messages", { title: `${name} handed you a customer chat`, body: "Open your Team inbox to answer.", url: `/messages/team/${conv}`, tag: `conv:${conv}` });
  });
}

/** New, Quoted, Paid or Done. */
export async function setChatLabel(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const id = uuid(s(fd.get("id"), 40));
  const label = cleanLabel(s(fd.get("label"), 8));
  if (!id || !label) redirect("/messages/team");
  const here = `/messages/team/${id}`;
  const { error } = await supabase.rpc("set_business_chat_label", { p_conversation: id, p_label: label });
  if (error) failed(here, error.message);
  done(here, label === "done" ? "done" : "labelled");
}

/** A follow-up reminder. The form's time is Manila time ("2026-12-23T14:30"); "clear" removes it. */
export async function setFollowUp(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const id = uuid(s(fd.get("chat_id"), 40));   // not "id": the form also has a named Clear button
  if (!id) redirect("/messages/team");
  const here = `/messages/team/${id}`;
  const clear = s(fd.get("clear"), 4) === "yes";
  const when = s(fd.get("at"), 16);
  if (!clear && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) failed(here, "bad_date");
  const at = clear ? null : new Date(`${when}:00+08:00`).toISOString();
  const { error } = await supabase.rpc("set_business_chat_follow_up", {
    p_conversation: id, p_at: at, p_note: clear ? null : s(fd.get("note"), FOLLOW_UP_NOTE_MAX) || null,
  });
  if (error) failed(here, error.message);
  done(here, clear ? "follow_up_cleared" : "follow_up");
}

/** Owner or manager: send a chat to a branch (its agents then see it), or "none" for no branch. */
export async function routeChat(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const id = uuid(s(fd.get("id"), 40));
  if (!id) redirect("/messages/team");
  const here = `/messages/team/${id}`;
  const raw = s(fd.get("branch"), 40);
  const branch = raw === "none" ? null : uuid(raw);
  if (raw !== "none" && !branch) redirect(here);
  const { error } = await supabase.rpc("route_business_chat", { p_conversation: id, p_branch: branch });
  if (error) failed(here, error.message);
  done(here, "routed");
}

/** A team note, from the chat screen without a page reload. */
export async function addTeamNote(conversationId: string, text: string): Promise<{ ok: true } | { ok: false; code: string }> {
  const { supabase } = await requireUser("/messages/team");
  const id = uuid(String(conversationId ?? ""));
  const body = String(text ?? "").trim().slice(0, NOTE_MAX);
  if (!id) return { ok: false, code: "not_found" };
  if (!body) return { ok: false, code: "empty" };
  const { error } = await supabase.rpc("add_business_note", { p_conversation: id, p_body: body });
  if (error) return { ok: false, code: teamErrorCode(error.message) };
  revalidatePath(`/messages/team/${id}`);
  return { ok: true };
}

// ----- Team members -------------------------------------------------------------------------------------------

const teamPage = (biz: string) => `/messages/team/manage?b=${biz}`;

export async function inviteTeamMember(fd: FormData) {
  const { supabase, user } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  const member = uuid(s(fd.get("member_id"), 40));
  const role = s(fd.get("role"), 8) === "manager" ? "manager" : "agent";
  const branch = uuid(s(fd.get("branch"), 40));
  if (!biz) redirect("/messages/team");
  if (!member) failed(teamPage(biz), "not_found");
  const { error } = await supabase.rpc("invite_business_team_member", { p_business: biz, p_user: member, p_role: role, p_branch: branch });
  if (error) failed(teamPage(biz), error.message);
  after(async () => {
    const [{ data: inbox }, cards] = await Promise.all([supabase.rpc("my_team_inboxes"), memberCards(supabase, [user.id])]);
    const name = ((inbox ?? []) as { business_id: string; name: string }[]).find((x) => x.business_id === biz)?.name ?? "a business";
    const who = cards.get(user.id)?.name ?? "A FLAME PH member";
    await notify(member, "messages", { title: `${who} invited you to answer customers for ${name}`, body: "Open Team inbox to say yes or no.", url: "/messages/team" });
  });
  done(teamPage(biz), "invited");
}

export async function answerTeamInvite(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  const yes = s(fd.get("answer"), 4) === "yes";
  if (!biz) redirect("/messages/team");
  const { error } = await supabase.rpc("answer_business_team_invite", { p_business: biz, p_accept: yes });
  if (error) failed("/messages/team", error.message);
  done(yes ? `/messages/team?b=${biz}` : "/messages/team", yes ? "joined" : "declined");
}

export async function removeTeamMember(fd: FormData) {
  const { supabase, user } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  const member = uuid(s(fd.get("member_id"), 40));
  if (!biz || !member) redirect("/messages/team");
  const { error } = await supabase.rpc("remove_business_team_member", { p_business: biz, p_user: member });
  if (error) failed(teamPage(biz), error.message);
  if (member === user.id) done("/messages/team", "left");
  done(teamPage(biz), "removed");
}

export async function setTeamRole(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  const member = uuid(s(fd.get("member_id"), 40));
  const role = s(fd.get("role"), 8) === "manager" ? "manager" : "agent";
  if (!biz || !member) redirect("/messages/team");
  const { error } = await supabase.rpc("set_business_team_role", { p_business: biz, p_user: member, p_role: role });
  if (error) failed(teamPage(biz), error.message);
  done(teamPage(biz), "role");
}

/** Owner or manager: put a staff member in a branch ("none" = all chats given to them only). */
export async function setMemberBranch(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  const member = uuid(s(fd.get("member_id"), 40));
  if (!biz || !member) redirect("/messages/team");
  const { error } = await supabase.rpc("set_business_team_branch", { p_business: biz, p_user: member, p_branch: uuid(s(fd.get("branch"), 40)) });
  if (error) failed(teamPage(biz), error.message);
  done(teamPage(biz), "moved");
}

// ----- Branches, greeting, away message and hours ----------------------------------------------------------------

export async function saveBranch(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  if (!biz) redirect("/messages/team");
  const { error } = await supabase.rpc("save_business_branch", { p_business: biz, p_id: uuid(s(fd.get("id"), 40)), p_name: s(fd.get("name"), 60) });
  if (error) failed(`${teamPage(biz)}#branches`, error.message);
  done(`${teamPage(biz)}#branches`, "branch");
}

export async function saveInboxSettings(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  if (!biz) redirect("/messages/team");
  const raw: Partial<Record<Day, [string, string] | null>> = {};
  for (const { key } of DAYS) raw[key] = fd.get(`${key}_on`) === "on" ? [s(fd.get(`${key}_open`), 5), s(fd.get(`${key}_close`), 5)] : null;
  const { error } = await supabase.rpc("save_business_inbox_settings", {
    p_business: biz,
    p_greeting_on: fd.get("greeting_on") === "on", p_greeting: s(fd.get("greeting"), AUTO_MAX) || null,
    p_away_on: fd.get("away_on") === "on", p_away: s(fd.get("away"), AUTO_MAX) || null,
    p_hours: cleanHours(raw),
  });
  if (error) failed(`${teamPage(biz)}#hours`, error.message);
  done(`${teamPage(biz)}#hours`, "settings");
}

// ----- Quick replies --------------------------------------------------------------------------------------------

export async function saveReply(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  if (!biz) redirect("/messages/team");
  const id = uuid(s(fd.get("id"), 40));
  const { error } = await supabase.rpc("save_business_reply", {
    p_business: biz, p_id: id, p_title: s(fd.get("title"), 60), p_body: s(fd.get("body"), 2000),
    p_shortcut: s(fd.get("shortcut"), 21).toLowerCase() || null,
  });
  if (error) failed(`${teamPage(biz)}#replies`, error.message);
  done(`${teamPage(biz)}#replies`, "saved");
}

export async function deleteReply(fd: FormData) {
  const { supabase } = await requireUser("/messages/team");
  const biz = uuid(s(fd.get("business_id"), 40));
  const id = uuid(s(fd.get("id"), 40));
  if (!biz || !id) redirect("/messages/team");
  const { error } = await supabase.rpc("delete_business_reply", { p_id: id });
  if (error) failed(`${teamPage(biz)}#replies`, error.message);
  done(`${teamPage(biz)}#replies`, "deleted");
}
