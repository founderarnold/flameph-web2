import Link from "next/link";
import { Avatar, Notice } from "@/components/ui";
import {
  AUTO_MAX, BRANCHES_MAX, DAYS, minutesText, openNow, REPLIES_MAX, REPLY_TITLE_MAX, ROLE_HELP, ROLE_LABELS,
  TEAM_MAX, type Branch, type InboxReport, type InboxSettings, type SavedReply, type TeamInbox, type TeamMember,
} from "@/lib/team-inbox";
import {
  deleteReply, inviteTeamMember, removeTeamMember, saveBranch, saveInboxSettings, saveReply, setMemberBranch, setTeamRole,
} from "@/app/account/team-inbox-actions";

const btn = "btn min-h-12 px-4";
export const REPORT_DAYS = 30;

/** Staff, branches, quick replies, greeting/away/hours and the report (0071). Data comes from the page; this only lays it out. */
export function TeamManageView(p: {
  me: string; cur: TeamInbox; runs: boolean; isOwner: boolean; owner: string | null; team: TeamMember[]; replies: SavedReply[];
  branches: Branch[]; settings: InboxSettings | null; report: InboxReport | null; candidates: string[]; names: Record<string, string>;
  onTeamCount: number; note: string | null; err: string | null;
}) {
  const { cur, runs, isOwner, owner, team, replies, branches, settings, report, candidates, note, err } = p;
  const user = { id: p.me };
  const b = cur.business_id;
  const nameOf = (id: string) => p.names[id] ?? "FLAME PH member";
  const canRemove = (m: TeamMember) => m.user_id !== user.id && (isOwner || (cur.my_role === "manager" && m.role === "agent"));
  const branchName = (id: string | null) => branches.find((x) => x.id === id)?.name;
  const hours = settings?.hours ?? {};
  const hasHours = Object.values(hours).some(Boolean);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/messages/team?b=${b}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Team inbox</Link>
      <h1 className="text-2xl font-bold">{cur.name}: {runs ? "staff, quick replies, hours and report" : "staff and quick replies"}</h1>
      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
      {err && <div role="alert"><Notice tone="danger">{err}</Notice></div>}

      {runs && (
        <section aria-labelledby="report-h" className="card space-y-3 p-4">
          <h2 id="report-h" className="text-lg font-bold">Last {REPORT_DAYS} days</h2>
          {report ? (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-xl bg-bg-soft p-3"><dt className="text-xs text-muted">Chats with customer messages</dt><dd className="text-2xl font-bold tabular-nums">{report.chats}</dd></div>
              <div className="rounded-xl bg-bg-soft p-3"><dt className="text-xs text-muted">Chats answered by your staff</dt><dd className="text-2xl font-bold tabular-nums">{report.answered}</dd></div>
              <div className="col-span-2 rounded-xl bg-bg-soft p-3 sm:col-span-1"><dt className="text-xs text-muted">Average time to first reply</dt><dd className="text-2xl font-bold tabular-nums">{minutesText(report.avg_reply_minutes)}</dd></div>
            </dl>
          ) : <p className="text-sm text-muted">The report shows once FLAME PH finishes a database update.</p>}
          <p className="text-xs text-muted">Counted from the messages themselves. The greeting and away message don&apos;t count as answers. Reply time is measured from a customer&apos;s question to the next reply by a person{report ? `, over ${report.replies} ${report.replies === 1 ? "question" : "questions"}` : ""}, including nights and weekends.</p>
        </section>
      )}

      <section aria-labelledby="team-h" className="card space-y-3 p-4">
        <h2 id="team-h" className="text-lg font-bold">Staff ({p.onTeamCount} of {TEAM_MAX})</h2>
        <ul className="divide-y divide-line">
          {owner && (
            <li className="flex min-h-16 items-center gap-3 py-2">
              <Avatar name={nameOf(owner)} size={40} />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{owner === user.id ? "You" : nameOf(owner)}</span><span className="text-sm text-muted">{ROLE_LABELS.owner} · sees every chat</span></span>
            </li>
          )}
          {team.map((m) => (
            <li key={m.user_id} className="space-y-2 py-3">
              <div className="flex items-center gap-3">
                <Avatar name={nameOf(m.user_id)} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{m.user_id === user.id ? "You" : nameOf(m.user_id)}</span>
                  <span className="text-sm text-muted">
                    {ROLE_LABELS[m.role]}{m.role === "agent" ? ` · ${branchName(m.branch_id) ? `${branchName(m.branch_id)} branch` : "chats given to them only"}` : " · sees every chat"}
                    {m.status === "invited" ? " · Invited, not answered yet" : ""}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pl-[52px]">
                {runs && m.role === "agent" && branches.length > 0 && (
                  <form action={setMemberBranch} className="flex gap-2">
                    <input type="hidden" name="business_id" value={b} /><input type="hidden" name="member_id" value={m.user_id} />
                    <label className="sr-only" htmlFor={`br-${m.user_id}`}>Branch for {nameOf(m.user_id)}</label>
                    <select id={`br-${m.user_id}`} name="branch" defaultValue={m.branch_id ?? ""} className="input min-h-12 text-[16px]">
                      <option value="">No branch</option>
                      {branches.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <button className={`${btn} btn-outline text-sm`}>Move</button>
                  </form>
                )}
                {isOwner && m.status === "active" && (
                  <form action={setTeamRole}>
                    <input type="hidden" name="business_id" value={b} /><input type="hidden" name="member_id" value={m.user_id} />
                    <input type="hidden" name="role" value={m.role === "manager" ? "agent" : "manager"} />
                    <button className={`${btn} btn-outline text-sm`}>{m.role === "manager" ? "Make agent" : "Make manager"}</button>
                  </form>
                )}
                {(canRemove(m) || m.user_id === user.id) && (
                  <form action={removeTeamMember}>
                    <input type="hidden" name="business_id" value={b} /><input type="hidden" name="member_id" value={m.user_id} />
                    <button className={`${btn} btn-ghost text-sm`} aria-label={m.user_id === user.id ? "Leave this business's staff" : `Remove ${nameOf(m.user_id)}`}>{m.user_id === user.id ? "Leave" : m.status === "invited" ? "Cancel invitation" : "Remove"}</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
        <dl className="grid gap-1 text-sm">
          {(["owner", "manager", "agent"] as const).map((r) => <div key={r}><dt className="inline font-semibold">{ROLE_LABELS[r]}: </dt><dd className="inline text-muted">{ROLE_HELP[r]}</dd></div>)}
        </dl>
        <p className="text-xs text-muted">Removing someone ends their access at once, and their chats go back to Unassigned. Nobody on the staff ever sees the owner&apos;s personal chats.</p>
      </section>

      {runs && (
        <section aria-labelledby="invite-h" className="card space-y-3 p-4">
          <h2 id="invite-h" className="text-lg font-bold">Add staff</h2>
          {candidates.length === 0 ? (
            <p className="text-sm text-muted">Invite people from your Friends. Add your staff as a Friend first on their FLAME PH page, then come back here.</p>
          ) : (
            <form action={inviteTeamMember} className="grid gap-3">
              <input type="hidden" name="business_id" value={b} />
              <label htmlFor="member" className="text-sm font-semibold">Friend</label>
              <select id="member" name="member_id" required className="input min-h-12 text-[16px]">
                {candidates.map((f) => <option key={f} value={f}>{nameOf(f)}</option>)}
              </select>
              <fieldset className="grid gap-2">
                <legend className="text-sm font-semibold">Role</legend>
                <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3"><input type="radio" name="role" value="agent" defaultChecked className="size-5" /> Agent: answers the chats given to them or their branch</label>
                {isOwner && <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3"><input type="radio" name="role" value="manager" className="size-5" /> Manager: sees every chat, runs the inbox</label>}
              </fieldset>
              {branches.length > 0 && (
                <>
                  <label htmlFor="inv-branch" className="text-sm font-semibold">Branch (for agents)</label>
                  <select id="inv-branch" name="branch" defaultValue="" className="input min-h-12 text-[16px]">
                    <option value="">No branch</option>
                    {branches.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </>
              )}
              <button className={`${btn} btn-primary`}>Send invitation</button>
              <p className="text-xs text-muted">They must say yes in their Team inbox before they see any chat.</p>
            </form>
          )}
        </section>
      )}

      {runs && (
        <section id="branches" aria-labelledby="branches-h" className="card scroll-mt-24 space-y-3 p-4">
          <h2 id="branches-h" className="text-lg font-bold">Branches ({branches.length} of {BRANCHES_MAX})</h2>
          <p className="text-sm text-muted">Send a chat to a branch and that branch&apos;s agents see it. Agents with no branch only see chats given to them.</p>
          {branches.length > 0 && (
            <ul className="space-y-2">
              {branches.map((x) => (
                <li key={x.id}>
                  <form action={saveBranch} className="flex gap-2">
                    <input type="hidden" name="business_id" value={b} /><input type="hidden" name="id" value={x.id} />
                    <label className="sr-only" htmlFor={`bn-${x.id}`}>Branch name</label>
                    <input id={`bn-${x.id}`} name="name" defaultValue={x.name} maxLength={60} required className="input min-h-12 min-w-0 flex-1 text-[16px]" />
                    <button className={`${btn} btn-outline text-sm`}>Rename</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          {branches.length < BRANCHES_MAX && (
            <form action={saveBranch} className="flex gap-2">
              <input type="hidden" name="business_id" value={b} />
              <label className="sr-only" htmlFor="new-branch">New branch name</label>
              <input id="new-branch" name="name" maxLength={60} required placeholder="e.g. Lipa" className="input min-h-12 min-w-0 flex-1 text-[16px]" />
              <button className={`${btn} btn-primary text-sm`}>Add branch</button>
            </form>
          )}
        </section>
      )}

      <section id="replies" aria-labelledby="replies-h" className="card scroll-mt-24 space-y-3 p-4">
        <h2 id="replies-h" className="text-lg font-bold">Quick replies ({replies.length} of {REPLIES_MAX})</h2>
        <p className="text-sm text-muted">Ready answers your staff use in a chat, then change before sending. Give one a shortcut like <code>/price</code> and typing it in the write box brings it up. Write <code>{"{name}"}</code> to put in the customer&apos;s first name.</p>
        {replies.length === 0 && <p className="text-sm text-muted">No quick replies yet.</p>}
        <ul className="space-y-3">
          {replies.map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-3">
              {runs ? (
                <details>
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2"><span className="min-w-0 truncate font-semibold">{r.shortcut && <code className="mr-2 text-primary">{r.shortcut}</code>}{r.title}</span><span className="shrink-0 text-sm text-primary underline">Change</span></summary>
                  <form action={saveReply} className="mt-2 grid gap-2">
                    <input type="hidden" name="business_id" value={b} /><input type="hidden" name="id" value={r.id} />
                    <label className="text-sm font-semibold" htmlFor={`t-${r.id}`}>Title</label>
                    <input id={`t-${r.id}`} name="title" defaultValue={r.title} maxLength={REPLY_TITLE_MAX} required className="input min-h-12 text-[16px]" />
                    <label className="text-sm font-semibold" htmlFor={`s-${r.id}`}>Shortcut (optional)</label>
                    <input id={`s-${r.id}`} name="shortcut" defaultValue={r.shortcut ?? ""} maxLength={21} pattern="/[a-z0-9\-]{1,20}" placeholder="/price" autoCapitalize="none" className="input min-h-12 text-[16px]" />
                    <label className="text-sm font-semibold" htmlFor={`b-${r.id}`}>Reply</label>
                    <textarea id={`b-${r.id}`} name="body" defaultValue={r.body} maxLength={2000} rows={4} required className="input text-[16px]" />
                    <button className={`${btn} btn-primary`}>Save</button>
                  </form>
                  <form action={deleteReply} className="mt-2">
                    <input type="hidden" name="business_id" value={b} /><input type="hidden" name="id" value={r.id} />
                    <button className={`${btn} btn-ghost w-full text-sm text-danger`}>Delete this quick reply</button>
                  </form>
                </details>
              ) : <p className="font-semibold">{r.shortcut && <code className="mr-2 text-primary">{r.shortcut}</code>}{r.title}</p>}
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted">{r.body}</p>
            </li>
          ))}
        </ul>
        {runs && replies.length < REPLIES_MAX && (
          <form action={saveReply} className="grid gap-2 rounded-xl bg-bg-soft p-3">
            <input type="hidden" name="business_id" value={b} />
            <p className="font-semibold">New quick reply</p>
            <label className="text-sm font-semibold" htmlFor="new-title">Title</label>
            <input id="new-title" name="title" maxLength={REPLY_TITLE_MAX} required placeholder="e.g. Price list" className="input min-h-12 text-[16px]" />
            <label className="text-sm font-semibold" htmlFor="new-short">Shortcut (optional)</label>
            <input id="new-short" name="shortcut" maxLength={21} pattern="/[a-z0-9\-]{1,20}" placeholder="/price" autoCapitalize="none" className="input min-h-12 text-[16px]" />
            <label className="text-sm font-semibold" htmlFor="new-body">Reply</label>
            <textarea id="new-body" name="body" maxLength={2000} rows={4} required placeholder="Hi {name}! 1 kg is ₱650, 250 g is ₱180." className="input text-[16px]" />
            <button className={`${btn} btn-primary`}>Add quick reply</button>
          </form>
        )}
      </section>

      {runs && (
        <section id="hours" aria-labelledby="hours-h" className="card scroll-mt-24 space-y-3 p-4">
          <h2 id="hours-h" className="text-lg font-bold">Greeting, away message and hours</h2>
          <p className="text-sm text-muted">
            Sent automatically, from {cur.name}. The greeting goes once, on a customer&apos;s first message. The away message goes when a customer writes outside your hours, at most once every 12 hours.
            {hasHours ? ` Right now you are ${openNow(hours) ? "open" : "closed"}.` : ""}
          </p>
          <form action={saveInboxSettings} className="grid gap-3">
            <input type="hidden" name="business_id" value={b} />
            <label className="flex min-h-12 items-center gap-3 font-semibold"><input type="checkbox" name="greeting_on" defaultChecked={settings?.greeting_on ?? false} className="size-5" /> Send a greeting</label>
            <label className="sr-only" htmlFor="greeting">Greeting</label>
            <textarea id="greeting" name="greeting" defaultValue={settings?.greeting ?? ""} maxLength={AUTO_MAX} rows={2} placeholder={`Hi! Thanks for messaging ${cur.name}. We'll reply soon.`} className="input text-[16px]" />
            <label className="flex min-h-12 items-center gap-3 font-semibold"><input type="checkbox" name="away_on" defaultChecked={settings?.away_on ?? false} className="size-5" /> Send an away message outside these hours</label>
            <label className="sr-only" htmlFor="away">Away message</label>
            <textarea id="away" name="away" defaultValue={settings?.away_message ?? ""} maxLength={AUTO_MAX} rows={2} placeholder="We're closed right now. We'll answer when we open at 8 AM." className="input text-[16px]" />
            <fieldset className="space-y-1">
              <legend className="text-sm font-semibold">Opening hours (Philippine time)</legend>
              {DAYS.map((d) => {
                const h = hours[d.key];
                return (
                  <div key={d.key} className="flex flex-wrap items-center gap-2">
                    <label className="flex min-h-12 w-32 items-center gap-2"><input type="checkbox" name={`${d.key}_on`} defaultChecked={Boolean(h)} className="size-5" /> {d.label}</label>
                    <label className="sr-only" htmlFor={`${d.key}_open`}>{d.label} opens</label>
                    <input id={`${d.key}_open`} type="time" name={`${d.key}_open`} defaultValue={h?.[0] ?? "08:00"} className="input min-h-12 w-28 text-[16px]" />
                    <span aria-hidden>to</span>
                    <label className="sr-only" htmlFor={`${d.key}_close`}>{d.label} closes</label>
                    <input id={`${d.key}_close`} type="time" name={`${d.key}_close`} defaultValue={h?.[1] && h[1] !== "24:00" ? h[1] : "17:00"} className="input min-h-12 w-28 text-[16px]" />
                  </div>
                );
              })}
              <p className="text-xs text-muted">Leave every day unticked to never send the away message. A day that&apos;s unticked counts as closed.</p>
            </fieldset>
            <button className={`${btn} btn-primary`}>Save greeting and hours</button>
          </form>
        </section>
      )}
    </div>
  );
}
