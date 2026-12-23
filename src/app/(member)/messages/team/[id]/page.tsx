import { notFound, redirect } from "next/navigation";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { requireUser } from "@/lib/auth";
import { TeamChatView } from "@/components/messages/TeamChatView";
import type { ShownNote } from "@/components/messages/TeamPanel";
import type { LiveMessage } from "@/app/account/message-actions";
import type { Reaction } from "@/components/messages/ChatExtras";
import { memberCards } from "@/lib/people";
import { LIVE_COLS_V3 } from "@/lib/messages";
import { ChatWordsProvider } from "@/components/messages/ChatLanguage";
import { getChatWords, translateConfigured } from "@/lib/chat-words-server";
import {
  canTakeOver, customerSide, eventText, fillReply, firstName, onTeamSide, peopleIn, ROLE_LABELS, runsInbox, TEAM_ERRORS, TEAM_NOTES, teamErrorCode,
  type Branch, type BusinessChat, type RecordCard, type SavedReply, type TeamMember, type TeamNote, type TeamRole,
} from "@/lib/team-inbox";

export const metadata = { title: "Customer chat", robots: { index: false } };

const PAGE = 50;

/**
 * One customer chat, from the business's side (0071). The customer's messages and the team's replies, who handles it
 * (take, take over, hand over, give back), branch, label, follow-up, who else is writing right now, staff-only notes,
 * quick replies, and quote/order cards from the real records.
 * The reply box shows only to the person handling it (or to anyone while it's unassigned): the database refuses
 * anyone else's message too, so two people can't answer at once even from two phones.
 */
export default async function TeamChatPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reply?: string; note?: string; team_error?: string; error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const here = `/messages/team/${id}`;
  const { supabase, user } = await requireUser(here);
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  const sw = await myChatSwitches(supabase, user.id);
  if (!sw.on.team) return <ChatPaused what="team" />;
  // Row level security: only the two members and (for a business chat) the business's team get the row.
  const { data: conv } = await supabase.from("conversations").select("*").eq("id", id).maybeSingle();
  if (!conv) notFound();
  const c = conv as BusinessChat;
  if (!c.business_id || !onTeamSide(c, user.id)) redirect(`/messages/${id}`);
  const customer = c.customer_id!;
  const owner = c.member_a === customer ? c.member_b : c.member_a;

  const [roleRes, bizRes, msgRes, teamRes, notesRes, repliesRes, reactsRes, blockedRes, , lastRes, branchRes, cardRes] = await Promise.all([
    supabase.rpc("business_team_role", { p_business: c.business_id }),
    supabase.rpc("my_team_inboxes"),
    supabase.from("direct_messages").select(LIVE_COLS_V3).eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE + 1),
    supabase.from("business_team_members").select("business_id, user_id, role, status, branch_id, joined_at").eq("business_id", c.business_id).eq("status", "active").limit(50),
    supabase.from("business_chat_notes").select("id, author_id, kind, body, created_at").eq("conversation_id", id).order("created_at", { ascending: true }).limit(200),
    supabase.from("business_saved_replies").select("id, title, body, shortcut").eq("business_id", c.business_id).order("title").limit(50),
    supabase.from("message_reactions").select("message_id, user_id, emoji").eq("conversation_id", id).limit(1000),
    supabase.rpc("is_blocked_between", { a: customer, b: owner }),
    supabase.rpc("mark_conversation_read", { p_conversation: id }),
    c.assigned_to ? supabase.from("direct_messages").select("created_at").eq("conversation_id", id).eq("sender_id", c.assigned_to).order("created_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("business_branches").select("id, business_id, name").eq("business_id", c.business_id).order("name").limit(30),
    supabase.from("chat_record_cards").select("*").eq("conversation_id", id).order("updated_at", { ascending: false }).limit(20),
  ]);
  const role = roleRes.data as TeamRole | null;
  if (!role) redirect(`/messages/${id}`);
  const bizName = ((bizRes.data ?? []) as { business_id: string; name: string }[]).find((x) => x.business_id === c.business_id)?.name ?? "Your business";
  const team = (teamRes.data ?? []) as TeamMember[];
  const notes = (notesRes.data ?? []) as TeamNote[];
  const replies = (repliesRes.data ?? []) as SavedReply[];
  const got = ((msgRes.data ?? []) as unknown as LiveMessage[]);
  const hasOlder = got.length > PAGE;
  const msgs = got.slice(0, PAGE).reverse();

  const cards = await memberCards(supabase, peopleIn(c, notes, team, owner));
  const nameOf = (uid: string) => cards.get(uid)?.name ?? "FLAME PH member";
  const names = new Map([...cards].map(([k, v]) => [k, firstName(v.name)]));
  const custName = nameOf(customer);
  // The team, by first name, for the chat bubbles ("Ana" over her replies). The owner is always on the team.
  const teamNames: Record<string, string> = Object.fromEntries([owner, ...team.map((t) => t.user_id)].filter((x) => x !== user.id).map((x) => [x, names.get(x) ?? "Teammate"]));
  const others = [owner, ...team.map((t) => t.user_id)].filter((x) => x !== user.id);
  const roleOf = (uid: string): TeamRole => (uid === owner ? "owner" : team.find((t) => t.user_id === uid)?.role ?? "agent");

  const blocked = Boolean(blockedRes.data);
  const mineNow = c.assigned_to === user.id;
  const free = !c.assigned_to;
  const canSend = !blocked && (free || mineNow);
  const takeOver = canTakeOver(role, c, (lastRes.data as { created_at: string } | null)?.created_at ?? null, user.id);
  const manager = runsInbox(role);
  const reply = replies.find((r) => r.id === sp.reply);
  const startText = canSend && reply ? fillReply(reply.body, custName) : undefined;
  const branches = (branchRes.data ?? []) as Branch[];
  const note = sp.note && TEAM_NOTES[sp.note] ? TEAM_NOTES[sp.note] : null;
  const err = sp.team_error ? TEAM_ERRORS[teamErrorCode(sp.team_error)] : null;
  const shownNotes: ShownNote[] = notes.map((n) => ({
    id: n.id, at: n.created_at, event: n.kind === "event",
    who: n.author_id === user.id ? "You" : names.get(n.author_id ?? "") ?? "Teammate",
    text: n.kind === "event" ? eventText(n, user.id, names) : n.body,
  }));
  const seenSide = customerSide(c);

  const { lang, words } = await getChatWords(sw.on.languages ? undefined : "en"); // Phase 6: chat words in English, Taglish or Bisaya

  return (
    <ChatWordsProvider lang={lang} words={words}>
    <TeamChatView id={id} me={user.id} c={c} role={role} bizName={bizName} custName={custName} custCard={cards.get(customer)}
      names={names} teamNames={teamNames} others={others.map((o) => ({ id: o, label: `${nameOf(o)} · ${ROLE_LABELS[roleOf(o)]}` }))}
      shownNotes={shownNotes} replies={replies} reply={reply} startText={startText} msgs={msgs} hasOlder={hasOlder}
      reactions={(reactsRes.data ?? []) as Reaction[]} blocked={blocked} canSend={canSend} takeOver={takeOver} manager={manager}
      note={note} err={err} serverError={sp.error} seenSide={seenSide} isOwner={user.id === owner}
      branches={branches} cards={(cardRes.data ?? []) as RecordCard[]} translate={translateConfigured() && sw.on.languages}
      languages={sw.on.languages} live={sw.on.live} measure={sw.on.metrics} />
    </ChatWordsProvider>
  );
}
