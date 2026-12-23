import Link from "next/link";
import { Avatar, EmptyState, Notice } from "@/components/ui";
import { shortTime } from "@/lib/messages";
import { firstName, followUpDue, labelInfo, ROLE_LABELS, runsInbox, TEAM_ERRORS, TEAM_VIEWS, teamUnread, type BusinessChat, type TeamInbox, type TeamView } from "@/lib/team-inbox";
import { answerTeamInvite } from "@/app/account/team-inbox-actions";

/** The Team inbox list (0071). Data comes from the page; this only lays it out (phone first). */
export function TeamInboxView(p: {
  me: string; invites: TeamInbox[]; active: TeamInbox[]; cur?: TeamInbox; shownView: TeamView; counts: Record<string, number>;
  list: BusinessChat[]; names: Record<string, string>; branchNames: Record<string, string>;
  note: string | null; err: string | null; unavailable: boolean;
}) {
  const { invites, active, cur, shownView, counts, list, note, err } = p;
  const user = { id: p.me };
  const error = p.unavailable;
  const name = (id: string | null) => (id ? p.names[id] ?? "FLAME PH member" : "");
  const href = (v: string, b = cur?.business_id) => `/messages/team?${new URLSearchParams({ ...(b ? { b } : {}), v })}`;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/messages" className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Messages</Link>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold">Team inbox</h1>
        {cur && (
          <Link href={`/messages/team/manage?b=${cur.business_id}`} className="inline-flex min-h-12 items-center text-sm font-semibold text-primary underline">{runsInbox(cur.my_role) ? "Staff, quick replies, hours and report" : "Staff and quick replies"}</Link>
        )}
      </div>
      <p className="text-sm text-muted">Customer chats for your business, shared by your staff. One person handles each chat at a time, so customers never get two answers.</p>
      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
      {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}
      {error && <Notice tone="info">{TEAM_ERRORS.unavailable}</Notice>}

      {invites.map((i) => (
        <section key={i.business_id} aria-label={`Invitation from ${i.name}`} className="card space-y-3 border-flame/50 p-4">
          <p className="font-bold">You&apos;re invited to answer customers for {i.name}</p>
          <p className="text-sm text-muted">{i.my_role === "manager"
            ? "As a manager, you'll see and answer all of this business's customer chats, read its staff notes, and add agents."
            : "As an agent, you'll see and answer the customer chats given to you or to your branch, and read their staff notes."} You won&apos;t see the owner&apos;s personal chats. You can leave any time.</p>
          <div className="grid grid-cols-2 gap-2">
            {(["yes", "no"] as const).map((a) => (
              <form key={a} action={answerTeamInvite}>
                <input type="hidden" name="business_id" value={i.business_id} /><input type="hidden" name="answer" value={a} />
                <button className={`btn min-h-12 w-full ${a === "yes" ? "btn-primary" : "btn-outline"}`}>{a === "yes" ? "Join the team" : "No, thanks"}</button>
              </form>
            ))}
          </div>
        </section>
      ))}

      {active.length > 1 && (
        <nav aria-label="Business" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-2 pb-1">
            {active.map((x) => (
              <li key={x.business_id} className="shrink-0">
                <Link href={href("mine", x.business_id)} aria-current={x.business_id === cur?.business_id ? "page" : undefined}
                  className={`inline-flex min-h-12 items-center gap-1 rounded-full border px-4 text-sm font-semibold ${x.business_id === cur?.business_id ? "border-primary bg-primary text-white" : "border-line bg-bg"}`}>
                  {x.name}{x.follow_ups > 0 && <span aria-label={`${x.follow_ups} follow-ups due`}>⏰</span>}{x.unread > 0 && <span className="rounded-full bg-flame px-1.5 text-xs text-white">{x.unread}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {!cur ? (
        !error && invites.length === 0 && (
          <EmptyState title="No team inbox yet." text="List your business in the FLAME PH directory. Customers can then chat with it, and you can add your staff to answer with you."
            cta={{ href: "/account/business", label: "Set up your business" }} />
        )
      ) : (
        <>
          <p className="text-sm"><span className="font-bold">{cur.name}</span> · You&apos;re the {ROLE_LABELS[cur.my_role].toLowerCase()}</p>
          <nav aria-label="Show" className="-mx-4 overflow-x-auto px-4">
            <ul className="flex gap-2 pb-1">
              {TEAM_VIEWS.map((v) => (
                <li key={v.key} className="shrink-0">
                  <Link href={href(v.key)} aria-current={shownView === v.key ? "page" : undefined}
                    className={`inline-flex min-h-12 items-center rounded-full border px-4 text-sm font-semibold ${shownView === v.key ? "border-flame bg-flame text-white" : "border-line bg-bg hover:bg-bg-soft"}`}>
                    {v.label}{counts[v.key] ? ` (${counts[v.key]})` : ""}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {list.length === 0 ? (
            <EmptyState title={shownView === "mine" ? "No chats assigned to you." : shownView === "done" ? "Nothing labelled Done yet." : shownView === "follow" ? "No follow-ups set." : "No customer chats here."}
              text={shownView === "mine" ? "Open Unassigned and take a chat, or wait for one to be handed to you." : "When customers tap “Chat with this business” on your page, their chats show here."} />
          ) : (
            <ul className="card divide-y divide-line">
              {list.map((c) => {
                const unread = teamUnread(c);
                const who = name(c.customer_id);
                const handler = !c.assigned_to ? "Unassigned" : c.assigned_to === user.id ? "You" : firstName(name(c.assigned_to));
                const lab = labelInfo(c.label);
                const due = followUpDue(c);
                return (
                  <li key={c.id}>
                    <Link href={`/messages/team/${c.id}#latest`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-bg-soft"
                      aria-label={`${who}${unread ? ", new message" : ""}, ${c.assigned_to ? `handled by ${handler === "You" ? "you" : handler}` : "unassigned"}`}>
                      <Avatar name={who} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate ${unread ? "font-extrabold" : "font-semibold"}`}>{who}</span>
                          <span className="shrink-0 text-xs text-muted">{c.last_message_at && shortTime(c.last_message_at)}</span>
                        </span>
                        <span className={`block truncate text-sm ${unread ? "font-semibold text-fg" : "text-muted"}`}>
                          {c.last_sender_id && c.last_sender_id !== c.customer_id ? `${c.last_sender_id === user.id ? "You" : firstName(name(c.last_sender_id)) || "Team"}: ` : ""}{c.last_preview}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${!c.assigned_to ? "bg-warn-soft text-warn" : c.assigned_to === user.id ? "bg-primary-soft text-primary" : "bg-bg-soft text-muted"}`}>
                            {!c.assigned_to ? "⏳ Unassigned" : `👤 ${handler}`}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${lab.tone}`}>{lab.label}</span>
                          {c.branch_id && p.branchNames[c.branch_id] && <span className="rounded-full bg-bg-soft px-2 py-0.5 text-xs text-muted">📍 {p.branchNames[c.branch_id]}</span>}
                          {c.follow_up_at && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${due ? "bg-warn-soft text-warn" : "bg-bg-soft text-muted"}`}>⏰ {new Date(c.follow_up_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}
                        </span>
                      </span>
                      {unread && <span aria-hidden className="size-3 shrink-0 rounded-full bg-flame" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
