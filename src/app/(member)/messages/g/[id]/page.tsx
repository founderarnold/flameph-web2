import Link from "next/link";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { GroupRoom } from "@/components/messages/GroupRoom";
import { ChatWordsProvider } from "@/components/messages/ChatLanguage";
import { getChatWords } from "@/lib/chat-words-server";
import type { Reaction } from "@/components/messages/ChatExtras";
import { memberCards } from "@/lib/people";
import { GROUP_COLS, GROUP_ERRORS, kindIcon, kindLabel, type GroupKind, type GroupMessage, type GroupRole, type NotifyMode } from "@/lib/group-chats";

export const metadata = { title: "Group chat", robots: { index: false } };
const PAGE = 50;

/** One group chat, chapter group or announcement channel (0070). Row level security decides who can read it. */
export default async function GroupChatPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const here = `/messages/g/${id}`;
  const { supabase, user } = await requireUser(here);
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  const sw = await myChatSwitches(supabase, user.id);
  if (!sw.on.groups) return <ChatPaused what="groups" />;
  const [{ data: g, error: gErr }, { data: role, error: rErr }] = await Promise.all([
    supabase.from("community_groups").select("id, kind, name, privacy, about, chapter_id, channel_chapter").eq("id", id).maybeSingle(),
    supabase.rpc("my_group_role", { p_group: id }),
  ]);
  if (rErr && /my_group_role|function/.test(rErr.message)) {
    return <div className="mx-auto max-w-2xl"><Notice tone="info">{GROUP_ERRORS.unavailable}</Notice></div>;
  }
  if (gErr || !g || !["chat", "channel", "chapter"].includes(g.kind)) notFound();
  const kind = g.kind as GroupKind;
  const myRole = (role ?? null) as GroupRole | null;
  if (!myRole) {
    // Asked to join and still waiting, or not in it at all.
    const { data: mine } = await supabase.from("group_members").select("status").eq("group_id", id).eq("user_id", user.id).maybeSingle();
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <Link href="/messages?v=groups" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Groups</Link>
        <Notice tone="info">{mine?.status === "pending" ? `You asked to join ${g.name}. An admin will let you in soon.` : "You aren't in this group. Ask one of its admins for an invite link."}</Notice>
      </div>
    );
  }

  const [{ data: rows }, { data: me }, { data: people }] = await Promise.all([
    supabase.from("group_messages").select(GROUP_COLS).eq("group_id", id).order("created_at", { ascending: false }).limit(PAGE + 1),
    supabase.from("group_members").select("notify, last_read_at, joined_at").eq("group_id", id).eq("user_id", user.id).maybeSingle(),
    kind === "channel" ? Promise.resolve({ data: [] }) : supabase.rpc("group_chat_members", { p_group: id }),
  ]);
  const got = (rows ?? []) as unknown as GroupMessage[];
  const msgs = got.slice(0, PAGE).reverse();
  const names: Record<string, string> = Object.fromEntries(((people ?? []) as { user_id: string; full_name: string; status: string }[])
    .filter((p) => p.status === "active").map((p) => [p.user_id, p.full_name]));
  // Channel senders (admins) are not in a member list: their names come from their member cards.
  const missing = [...new Set(msgs.map((m) => m.sender_id))].filter((s) => !names[s]);
  if (missing.length) { const cards = await memberCards(supabase, missing); for (const s of missing) names[s] = cards.get(s)?.name ?? "FLAME PH member"; }
  if (!names[user.id]) names[user.id] = (await memberCards(supabase, [user.id])).get(user.id)?.name ?? "You";
  const { data: reacts } = msgs.length
    ? await supabase.from("group_message_reactions").select("message_id, user_id, emoji").in("message_id", msgs.map((m) => m.id)).limit(2000)
    : { data: [] };
  await supabase.rpc("mark_group_read", { p_group: id });
  const count = kind === "channel" ? null : Object.keys(names).length;

  // Phase 6: the shared chat pieces (menus, files, voice notes) use the member's chat language. No Translate in groups.
  const { lang, words } = await getChatWords(sw.on.languages ? undefined : "en");
  return (
    <ChatWordsProvider lang={lang} words={words}>
    <div className="mx-auto max-w-2xl space-y-3">
      <Link href="/messages?v=groups" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Groups</Link>
      <header className="card flex items-center gap-3 p-3">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-soft text-2xl">{kindIcon(kind)}</span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold">{g.name}</h1>
          <p className="text-sm text-muted">{kindLabel({ kind, privacy: g.privacy })}{count ? ` · ${count} ${count === 1 ? "member" : "members"}` : ""}</p>
        </div>
        <Link href={`${here}/info`} className="btn btn-outline min-h-12 shrink-0 px-3 text-sm">{kind === "channel" ? "Alerts" : "Members"}</Link>
      </header>
      {sp.error && <Notice tone="danger">{GROUP_ERRORS[sp.error] ?? GROUP_ERRORS.failed}</Notice>}
      <GroupRoom groupId={id} me={user.id} myName={names[user.id]} kind={kind} role={myRole} groupName={g.name}
        initial={msgs} hasOlder={got.length > PAGE} myReadAtBefore={(me?.last_read_at ?? me?.joined_at ?? null) as string | null}
        notify={((me?.notify as NotifyMode | undefined) ?? "all")} names={names} initialReactions={(reacts ?? []) as Reaction[]} backPath={here}
        live={sw.on.live} measure={sw.on.metrics} />
    </div>
    </ChatWordsProvider>
  );
}
