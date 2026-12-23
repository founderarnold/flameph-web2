import Link from "next/link";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatPaused } from "@/components/messages/ChatPilot";
import { requireUser } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { REPORT_DAYS, TeamManageView } from "@/components/messages/TeamManageView";
import { friendLists, memberCards } from "@/lib/people";
import {
  BRANCHES_MAX, REPLIES_MAX, runsInbox, TEAM_ERRORS, TEAM_NOTES, teamErrorCode,
  type Branch, type InboxReport, type InboxSettings, type SavedReply, type TeamInbox, type TeamMember,
} from "@/lib/team-inbox";

export const metadata = { title: "Staff, quick replies and hours", robots: { index: false } };


/**
 * Staff, branches, quick replies, greeting / away message / hours, and the report for one business (0071).
 * The owner adds managers and agents; managers add agents. People are invited from the member's Friends and must say
 * yes before they see any chat. Agents see only chats given to them or to their branch. Everything that changes the
 * inbox (branches, quick replies, hours, report) is for the owner and managers; the database checks it again.
 */
export default async function ManageTeamPage({ searchParams }: { searchParams: Promise<{ b?: string; note?: string; team_error?: string }> }) {
  const { supabase, user } = await requireUser("/messages/team");
  // Chat launch switch (0073): this part of chat can be paused without a redeploy.
  if (!(await myChatSwitches(supabase, user.id)).on.team) return <ChatPaused what="team" />;
  const sp = await searchParams;
  const { data: rows, error } = await supabase.rpc("my_team_inboxes");
  const cur = ((error ? [] : rows ?? []) as TeamInbox[]).find((x) => x.business_id === sp.b && x.my_status === "active");
  if (!cur) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Link href="/messages/team" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Team inbox</Link>
        <Notice tone="info">{error ? TEAM_ERRORS.unavailable : "You're not on this business's staff."}</Notice>
      </div>
    );
  }
  const b = cur.business_id;
  const runs = runsInbox(cur.my_role);
  const [{ data: teamRows }, { data: replyRows }, { data: branchRows }, { data: setRow }, reportRes, lists, { data: biz }] = await Promise.all([
    supabase.from("business_team_members").select("business_id, user_id, role, status, branch_id, joined_at").eq("business_id", b).order("created_at").limit(50),
    supabase.from("business_saved_replies").select("id, title, body, shortcut").eq("business_id", b).order("title").limit(REPLIES_MAX),
    supabase.from("business_branches").select("id, business_id, name").eq("business_id", b).order("name").limit(BRANCHES_MAX),
    supabase.from("business_inbox_settings").select("*").eq("business_id", b).maybeSingle(),
    runs ? supabase.rpc("business_inbox_report", { p_business: b, p_days: REPORT_DAYS }) : Promise.resolve({ data: null }),
    runs ? friendLists(supabase, user.id) : Promise.resolve({ friends: [] as string[] }),
    supabase.from("businesses").select("owner_id").eq("id", b).maybeSingle(),
  ]);
  const team = (teamRows ?? []) as TeamMember[];
  const replies = (replyRows ?? []) as SavedReply[];
  const branches = (branchRows ?? []) as Branch[];
  const settings = setRow as InboxSettings | null;
  const report = ((reportRes.data ?? []) as InboxReport[])[0] ?? null;
  const owner = (biz as { owner_id?: string } | null)?.owner_id ?? (cur.my_role === "owner" ? user.id : null);
  const onTeam = new Set([...(owner ? [owner] : []), ...team.map((t) => t.user_id)]);
  const candidates = lists.friends.filter((f) => !onTeam.has(f));
  const cards = await memberCards(supabase, [...onTeam, ...candidates]);
  const note = sp.note && TEAM_NOTES[sp.note] ? TEAM_NOTES[sp.note] : null;
  const err = sp.team_error ? TEAM_ERRORS[teamErrorCode(sp.team_error)] : null;

  return (
    <TeamManageView me={user.id} cur={cur} runs={runs} isOwner={cur.my_role === "owner"} owner={owner} team={team} replies={replies}
      branches={branches} settings={settings} report={report} candidates={candidates} onTeamCount={onTeam.size}
      names={Object.fromEntries([...cards].map(([k, v]) => [k, v.name]))} note={note} err={err} />
  );
}
