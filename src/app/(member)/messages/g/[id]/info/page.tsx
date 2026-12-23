import Link from "next/link";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { CopyLink } from "@/components/messages/CopyLink";
import { manageGroup } from "@/app/account/group-chat-actions";
import { ORG } from "@/lib/site";
import {
  GROUP_ERRORS, GROUP_MAX, NOTIFY_LABELS, ROLE_LABELS, inviteUrl, isAdminRole, kindLabel,
  type GroupKind, type GroupMember, type GroupRole, type NotifyMode,
} from "@/lib/group-chats";

export const metadata = { title: "Group members and settings", robots: { index: false } };

const NOTES: Record<string, string> = {
  created: "Your group is ready. Share the invite link below with the people you want in it.",
  saved: "Saved.", approved: "Let in.", declined: "Request turned down.", removed: "Removed from the group. They no longer get its messages.",
  blocked: "Removed and blocked. They can't come back with the invite link.", invite_off: "Invite link turned off. Nobody can join with it.",
  invite_on: "Invite link turned on.", invite_new: "New invite link made. The old one no longer works.",
};
const btn = "btn min-h-12 px-3 text-sm";

/** Members, join requests, roles, invite link and alerts for one group (0070). Admin tools show only to admins. */
export default async function GroupInfoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const here = `/messages/g/${id}/info`;
  const { supabase, user } = await requireUser(here);
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  if (!(await myChatSwitches(supabase, user.id)).on.groups) return <ChatPaused what="groups" />;
  const [{ data: g }, { data: role }, { data: me }] = await Promise.all([
    supabase.from("community_groups").select("id, kind, name, privacy, about, invite_on").eq("id", id).maybeSingle(),
    supabase.rpc("my_group_role", { p_group: id }),
    supabase.from("group_members").select("notify").eq("group_id", id).eq("user_id", user.id).maybeSingle(),
  ]);
  if (!g || !role || !["chat", "channel", "chapter"].includes(g.kind)) notFound();
  const kind = g.kind as GroupKind;
  const myRole = role as GroupRole;
  const admin = isAdminRole(myRole);
  const owner = myRole === "owner";
  const notify = ((me?.notify as NotifyMode | undefined) ?? "all");
  const [{ data: people }, { data: code }] = await Promise.all([
    kind === "channel" ? Promise.resolve({ data: [] }) : supabase.rpc("group_chat_members", { p_group: id }),
    admin && kind === "chat" ? supabase.rpc("group_invite_code", { p_group: id }) : Promise.resolve({ data: null }),
  ]);
  const list = (people ?? []) as GroupMember[];
  const active = list.filter((p) => p.status === "active");
  const waiting = list.filter((p) => p.status === "pending");
  const link = typeof code === "string" && code ? inviteUrl(ORG.url, code) : null;
  const note = sp.note ? NOTES[sp.note] : null;
  const err = sp.error ? GROUP_ERRORS[sp.error] ?? GROUP_ERRORS.failed : null;
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />;

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Link href={`/messages/g/${id}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Back to the chat</Link>
      <header className="card p-3">
        <h1 className="text-xl font-bold">{g.name}</h1>
        <p className="text-sm text-muted">{kindLabel({ kind, privacy: g.privacy })}{kind !== "channel" ? ` · ${active.length} of ${kind === "chat" ? GROUP_MAX : "all"} members` : ""} · You are {ROLE_LABELS[myRole].toLowerCase()}</p>
        {g.about && <p className="mt-1 text-sm">{g.about}</p>}
      </header>
      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
      {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}

      <section aria-labelledby="alerts-h" className="card space-y-2 p-3">
        <h2 id="alerts-h" className="font-bold">Your alerts for this {kind === "channel" ? "channel" : "group"}</h2>
        <form action={manageGroup} className="space-y-2">
          {hidden("group_id", id)}{hidden("what", "notify")}{hidden("back", here)}
          <fieldset className="space-y-1">
            <legend className="sr-only">Alerts</legend>
            {(Object.keys(NOTIFY_LABELS) as NotifyMode[]).filter((k) => kind !== "channel" || k !== "mentions").map((k) => (
              <label key={k} className="flex min-h-12 items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary">
                <input type="radio" name="mode" value={k} defaultChecked={notify === k} className="mt-1 size-5" />
                <span><span className="block font-semibold">{NOTIFY_LABELS[k].label}</span><span className="block text-sm text-muted">{NOTIFY_LABELS[k].help}</span></span>
              </label>
            ))}
          </fieldset>
          <button className={`${btn} btn-primary w-full`}>Save alerts</button>
        </form>
      </section>

      {admin && kind === "chat" && (
        <section aria-labelledby="invite-h" className="card space-y-2 p-3">
          <h2 id="invite-h" className="font-bold">Invite link</h2>
          {link ? (
            <>
              <p className="text-sm text-muted">Anyone with this link {g.privacy === "private" ? "can ask to join; you or another admin let them in" : "can join"}. Share it only with people you want in the group.</p>
              <CopyLink url={link} />
            </>
          ) : <p className="text-sm text-muted">The invite link is off. Nobody can join with it.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", link ? "invite_off" : "invite_on")}{hidden("back", here)}
              <button className={`${btn} btn-outline w-full`}>{link ? "Turn the link off" : "Turn the link on"}</button></form>
            <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", "invite_new")}{hidden("back", here)}
              <button className={`${btn} btn-outline w-full`}>Make a new link</button></form>
          </div>
        </section>
      )}

      {admin && waiting.length > 0 && (
        <section aria-labelledby="req-h" className="card space-y-2 p-3">
          <h2 id="req-h" className="font-bold">Asking to join ({waiting.length})</h2>
          <ul className="space-y-2">
            {waiting.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2">
                <span className="min-w-0 flex-1 font-semibold">{p.full_name}</span>
                <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", "approve")}{hidden("user_id", p.user_id)}{hidden("back", here)}
                  <button className={`${btn} btn-primary`} aria-label={`Let ${p.full_name} in`}>Let in</button></form>
                <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", "decline")}{hidden("user_id", p.user_id)}{hidden("back", here)}
                  <button className={`${btn} btn-outline`} aria-label={`Turn down ${p.full_name}`}>Turn down</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {kind !== "channel" && (
        <section aria-labelledby="members-h" className="card space-y-2 p-3">
          <h2 id="members-h" className="font-bold">Members ({active.length})</h2>
          {kind === "chapter" && <p className="text-sm text-muted">Members of the chapter and people who joined its group. The chapter&apos;s leader is an admin here.</p>}
          <ul className="divide-y divide-line">
            {active.map((p) => {
              const canRemove = admin && p.user_id !== user.id && p.role !== "owner" && (p.role !== "admin" || owner);
              return (
                <li key={p.user_id} className="py-2">
                  <div className="flex min-h-12 items-center gap-2">
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.full_name}{p.user_id === user.id ? " (you)" : ""}</span>
                      {p.role !== "member" && <span className="text-xs font-bold text-primary">{ROLE_LABELS[p.role]}</span>}</span>
                  </div>
                  {(canRemove || (owner && p.user_id !== user.id && kind === "chat")) && (
                    <details className="mt-1">
                      <summary className={`${btn} btn-outline inline-flex cursor-pointer list-none items-center`}>Manage {p.full_name}</summary>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        {owner && kind === "chat" && (
                          <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", p.role === "admin" ? "make_member" : "make_admin")}{hidden("user_id", p.user_id)}{hidden("back", here)}
                            <button className={`${btn} btn-outline w-full`}>{p.role === "admin" ? "Make a member" : "Make an admin"}</button></form>
                        )}
                        {canRemove && kind === "chat" && (
                          <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", "remove")}{hidden("user_id", p.user_id)}{hidden("back", here)}
                            <button className={`${btn} btn-outline w-full`}>Remove</button></form>
                        )}
                        {canRemove && (
                          <form action={manageGroup}>{hidden("group_id", id)}{hidden("what", "block")}{hidden("user_id", p.user_id)}{hidden("back", here)}
                            <button className={`${btn} w-full bg-danger text-white`}>Remove and block</button></form>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">Removing takes effect at once: they stop getting this group&apos;s messages, even on a screen that is open. Blocking also stops them coming back with the link.</p>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {kind === "channel" && <p className="card p-3 text-sm text-muted">{admin ? "You can post in this channel. Readers can only read and react." : "Only admins post in this channel. You can read and react."}</p>}

      {kind === "chat" && (
        <section aria-labelledby="leave-h" className="card space-y-2 p-3">
          <h2 id="leave-h" className="font-bold">Leave the group</h2>
          <details>
            <summary className={`${btn} btn-outline inline-flex w-full cursor-pointer list-none items-center justify-center`}>Leave {g.name}</summary>
            <form action={manageGroup} className="mt-2 space-y-2">{hidden("group_id", id)}{hidden("what", "leave")}{hidden("back", here)}
              <p className="text-sm text-muted">You stop getting its messages at once.{owner ? " You are the owner: the longest-serving admin (or member) becomes the owner." : ""}</p>
              <button className={`${btn} w-full bg-danger text-white`}>Yes, leave</button>
            </form>
          </details>
        </section>
      )}
      <p className="text-xs text-muted">See something wrong? Tap Report under the message. {kind === "chat" ? "Reports from this group go to the FLAME PH admins." : "Reports go to the chapter's moderators."} Moderators see only the reported message.</p>
    </div>
  );
}
