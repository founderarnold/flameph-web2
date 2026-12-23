import Link from "next/link";
import { Avatar, Notice } from "@/components/ui";
import { ChatRoom } from "@/components/messages/ChatRoom";
import { TeamPanel, type ShownNote } from "@/components/messages/TeamPanel";
import type { LiveMessage } from "@/app/account/message-actions";
import type { Reaction } from "@/components/messages/ChatExtras";
import { RecordCards } from "@/components/messages/RecordCards";
import { ChatLangPicker } from "@/components/messages/ChatLanguage";
import { assignChat, routeChat, setChatLabel, setFollowUp } from "@/app/account/team-inbox-actions";
import type { MemberCard } from "@/lib/people";
import { MSG_ERRORS } from "@/lib/messages";
import {
  businessReadAt, customerReadAt, FOLLOW_UP_NOTE_MAX, followUpDue, handlerText, labelInfo, LABELS, QUIET_MINUTES, ROLE_LABELS, teamState,
  type Branch, type BusinessChat, type RecordCard, type SavedReply, type TeamRole,
} from "@/lib/team-inbox";

const pill = "inline-flex min-h-12 items-center justify-center rounded-full border px-4 text-sm font-semibold";

/** The business's side of one customer chat (0071). Data comes from the page; this only lays it out (phone first). */
export function TeamChatView(p: {
  id: string; me: string; c: BusinessChat; role: TeamRole; bizName: string; custName: string; custCard?: MemberCard;
  names: Map<string, string>; teamNames: Record<string, string>; others: { id: string; label: string }[];
  shownNotes: ShownNote[]; replies: SavedReply[]; reply?: SavedReply; startText?: string;
  msgs: LiveMessage[]; hasOlder: boolean; reactions: Reaction[]; blocked: boolean; canSend: boolean; takeOver: boolean;
  manager: boolean; note: string | null; err: string | null; serverError?: string; seenSide: "a" | "b"; isOwner: boolean;
  branches: Branch[]; cards: RecordCard[];
  /** Phase 6: "Translate" under the customer's messages (a business chat), when the site has a Google key. */
  translate?: boolean;
  /** Launch switches (0073). */
  languages?: boolean; live?: boolean; measure?: boolean;
}) {
  const { id, c, role, bizName, custName, custCard, names, others, reply, replies, me } = p;
  const here = `/messages/team/${id}`;
  const mineNow = c.assigned_to === me;
  const free = !c.assigned_to;
  const label = labelInfo(c.label);
  const manager = p.manager;
  const branch = p.branches.find((b) => b.id === c.branch_id);
  // The follow-up form starts at tomorrow 9 AM (Manila time) when none is set.
  const tomorrow9 = new Date(Date.now() + 8 * 3600e3 + 24 * 3600e3).toISOString().slice(0, 10) + "T09:00";
  const followValue = c.follow_up_at ? new Date(Date.parse(c.follow_up_at) + 8 * 3600e3).toISOString().slice(0, 16) : tomorrow9;
  const due = followUpDue(c);
  const Assign = ({ to, label, primary }: { to: string; label: string; primary?: boolean }) => (
    <form action={assignChat}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={to} />
      <button className={`${pill} w-full ${primary ? "border-primary bg-primary text-white" : "border-line bg-bg hover:border-primary"}`}>{label}</button>
    </form>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Link href={`/messages/team?b=${c.business_id}`} className="inline-flex min-h-12 items-center gap-1 font-semibold text-primary"><span aria-hidden>←</span> Team inbox</Link>
      <header className="card flex items-center gap-3 p-3">
        <Avatar name={custName} size={44} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold">{custName}</h1>
          <p className="truncate text-sm text-muted">Customer of {bizName}{branch ? ` · ${branch.name} branch` : ""}{custCard?.city ? ` · ${custCard.city}` : ""}</p>
          {custCard?.slug && <Link href={`/members/${custCard.slug}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">See their page</Link>}
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${label.tone}`}>{label.label}</span>
      </header>

      {p.note && <div role="status"><Notice tone="ok">{p.note}</Notice></div>}
      {p.err && <div role="alert"><Notice tone="danger">{p.err}</Notice></div>}

      <TeamPanel conversationId={id} me={me} myName={names.get(me) ?? "A teammate"} notes={p.shownNotes} shownState={teamState(c)}>
        <div className="flex items-center gap-2">
          <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full text-lg ${free ? "bg-warn-soft" : mineNow ? "bg-primary-soft" : "bg-bg-soft"}`}>{free ? "⏳" : "👤"}</span>
          <p className="min-w-0 flex-1 font-bold">{handlerText(c, me, names)}</p>
          <span className="shrink-0 text-xs text-muted">You: {ROLE_LABELS[role]}</span>
        </div>
        {free && <p className="text-sm text-muted">Nobody has this chat yet. Take it, or just reply: the first person to reply takes it.</p>}
        {!free && !mineNow && (
          <p className="rounded-xl bg-bg-soft p-3 text-sm">
            Your reply box is closed so the customer doesn&apos;t get two answers.{" "}
            {p.takeOver ? "You can take over if needed; the team will see it." : `You can take over after ${QUIET_MINUTES} quiet minutes, or ask a manager. Leave a staff note meanwhile.`}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {free && <Assign to="me" label="Take this chat" primary />}
          {!free && !mineNow && p.takeOver && <Assign to="me" label="Take over" primary />}
          {mineNow && <Assign to="none" label="Give back" />}
        </div>

        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">Label</legend>
          <div className="grid grid-cols-4 gap-1">
            {LABELS.map((l) => (
              <form key={l.key} action={setChatLabel}>
                <input type="hidden" name="id" value={id} /><input type="hidden" name="label" value={l.key} />
                <button aria-pressed={c.label === l.key} className={`${pill} w-full px-2 ${c.label === l.key ? `${l.tone} border-transparent` : "border-line bg-bg hover:border-primary"}`}>{l.label}</button>
              </form>
            ))}
          </div>
        </fieldset>

        <details className="rounded-xl border border-line" open={due || undefined}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 font-semibold">
            <span aria-hidden>⏰</span>
            <span className="min-w-0 flex-1 truncate">{c.follow_up_at ? `Follow up ${new Date(c.follow_up_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${c.follow_up_note ? ` · ${c.follow_up_note}` : ""}` : "Set a follow-up reminder"}</span>
            {due && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold">Due</span>}
            <span aria-hidden>▼</span>
          </summary>
          <form action={setFollowUp} className="grid gap-2 p-3 pt-0">
            <input type="hidden" name="chat_id" value={id} />
            <label className="grid gap-1 text-sm font-semibold">When (Philippine time)
              <input type="datetime-local" name="at" defaultValue={followValue} required className="input min-h-12 text-[16px]" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">What to do (optional)
              <input name="note" maxLength={FOLLOW_UP_NOTE_MAX} defaultValue={c.follow_up_note ?? ""} placeholder="Call back about delivery" className="input min-h-12 text-[16px]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button className={`${pill} border-primary bg-primary text-white`}>Save follow-up</button>
              {c.follow_up_at && <button name="clear" value="yes" formNoValidate className={`${pill} border-line bg-bg`}>Clear</button>}
            </div>
            <p className="text-xs text-muted">It shows under Follow-ups in your Team inbox from a day before. There is no phone alarm yet.</p>
          </form>
        </details>

        {manager && p.branches.length > 0 && (
          <form action={routeChat} className="flex items-end gap-2">
            <input type="hidden" name="id" value={id} />
            <label className="grid min-w-0 flex-1 gap-1 text-sm font-semibold">Branch (its agents will see this chat)
              <select name="branch" defaultValue={c.branch_id ?? "none"} className="input min-h-12 text-[16px]">
                <option value="none">No branch (managers and the person handling it)</option>
                {p.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <button className={`${pill} shrink-0 border-line bg-bg`}>Send</button>
          </form>
        )}
        {(mineNow || manager) && others.length > 0 && (
          <details className="rounded-xl border border-line">
            <summary className="flex min-h-12 cursor-pointer list-none items-center px-3 font-semibold">{mineNow ? "Hand over to a teammate" : "Assign to a teammate"} <span aria-hidden className="ml-auto">▼</span></summary>
            <div className="grid gap-2 p-3 pt-0">
              {others.filter((o) => o.id !== c.assigned_to).map((o) => <Assign key={o.id} to={o.id} label={o.label} />)}
              {manager && !free && !mineNow && <Assign to="none" label="Unassign" />}
            </div>
          </details>
        )}
      </TeamPanel>

      <RecordCards cards={p.cards} />

      {p.canSend && replies.length > 0 && (
        <nav aria-label="Quick replies" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-2 pb-1">
            {replies.map((r) => (
              <li key={r.id} className="shrink-0">
                <Link href={`${here}?reply=${r.id}#write`} replace scroll={false} aria-current={reply?.id === r.id ? "true" : undefined}
                  className={`${pill} ${reply?.id === r.id ? "border-primary bg-primary-soft text-primary" : "border-line hover:border-primary"}`}>💬 {r.title}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <ChatRoom key={reply?.id ?? "chat"} conversationId={id} me={me} otherName={custName} initial={p.msgs} hasOlder={p.hasOlder}
        theirReadAt={customerReadAt(c)} myReadAtBefore={businessReadAt(c)} canSend={p.canSend} startText={p.startText}
        serverError={p.serverError ? MSG_ERRORS[p.serverError] ?? MSG_ERRORS.failed : null} backPath={here} comforts
        initialReactions={p.reactions} team={p.teamNames} seenSide={p.seenSide} quickReplies={replies}
        noReport={!p.isOwner} emptyText={`Only ${custName} and the ${bizName} staff who handle this chat can read it. Staff notes never reach the customer. The customer sees your first name on your replies.`} translate={p.translate}
        live={p.live !== false} measure={p.measure} measurePlace="team" />
      {p.languages !== false && <ChatLangPicker translate={p.translate} />}

      {p.blocked && <Notice tone="info">{custName} blocked {bizName}, so nobody on the team can reply here.</Notice>}
    </div>
  );
}
