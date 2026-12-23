import { requireUser } from "@/lib/auth";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { memberCards } from "@/lib/people";
import { cleanView, inView, TEAM_ERRORS, TEAM_NOTES, TEAM_VIEWS, teamErrorCode, teamUnread, type Branch, type BusinessChat, type TeamInbox } from "@/lib/team-inbox";
import { TeamInboxView } from "@/components/messages/TeamInboxView";

export const metadata = { title: "Team inbox", robots: { index: false } };

/**
 * Team inbox (FLAME PH Chat, Phase 5, 0071): customer chats for the businesses the member answers for. Mine first,
 * then Unassigned, All open, Follow-ups and Done. Each chat shows who is handling it, its label and branch, so two
 * people don't answer the same customer. Row level security returns only the chats this member may see: owners and
 * managers all of them, agents only those given to them or to their branch.
 */
export default async function TeamInboxPage({ searchParams }: { searchParams: Promise<{ b?: string; v?: string; note?: string; team_error?: string }> }) {
  const { supabase, user } = await requireUser("/messages/team");
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  if (!(await myChatSwitches(supabase, user.id)).on.team) return <ChatPaused what="team" />;
  const sp = await searchParams;
  const { data: rows, error } = await supabase.rpc("my_team_inboxes");
  const inboxes = (error ? [] : (rows ?? [])) as TeamInbox[];
  const invites = inboxes.filter((x) => x.my_status === "invited");
  const active = inboxes.filter((x) => x.my_status === "active");
  const cur = active.find((x) => x.business_id === sp.b) ?? active.find((x) => x.unread > 0) ?? active[0];
  const view = cleanView(sp.v);
  const note = sp.note && TEAM_NOTES[sp.note] ? TEAM_NOTES[sp.note] : null;
  const err = sp.team_error ? TEAM_ERRORS[teamErrorCode(sp.team_error)] : null;

  const [{ data: chatRows }, { data: branchRows }] = cur
    ? await Promise.all([
        supabase.from("conversations").select("*").eq("business_id", cur.business_id).not("customer_id", "is", null)
          .not("last_message_at", "is", null).order("last_message_at", { ascending: false }).limit(200),
        supabase.from("business_branches").select("id, business_id, name").eq("business_id", cur.business_id).limit(30),
      ])
    : [{ data: [] }, { data: [] }];
  const chats = (chatRows ?? []) as BusinessChat[];
  const cards = await memberCards(supabase, chats.flatMap((c) => [c.customer_id!, c.assigned_to, c.last_sender_id].filter((x): x is string => Boolean(x))));
  const counts = Object.fromEntries(TEAM_VIEWS.map((v) => [v.key, chats.filter((c) => inView(c, v.key, user.id)).length]));
  // "Mine" is empty but others wait: open Unassigned, so the first screen is never an empty list by mistake.
  const shownView = !sp.v && view === "mine" && counts.mine === 0 && counts.waiting > 0 ? "waiting" : view;
  const list = chats.filter((c) => inView(c, shownView, user.id))
    .sort(shownView === "follow"
      ? (a, b) => (a.follow_up_at ?? "").localeCompare(b.follow_up_at ?? "")   // soonest first
      : (a, b) => Number(teamUnread(b)) - Number(teamUnread(a)) || (b.last_message_at ?? "").localeCompare(a.last_message_at ?? ""));

  return (
    <TeamInboxView me={user.id} invites={invites} active={active} cur={cur} shownView={shownView} counts={counts} list={list}
      names={Object.fromEntries([...cards].map(([k, v]) => [k, v.name]))}
      branchNames={Object.fromEntries(((branchRows ?? []) as Branch[]).map((x) => [x.id, x.name]))} note={note} err={err} unavailable={Boolean(error)} />
  );
}
