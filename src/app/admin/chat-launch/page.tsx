import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import {
  CALL_SWITCHES, CALL_SWITCH_NAMES, CHAT_SWITCHES, CHAT_SWITCH_NAMES, COMPLAINT_REASONS, MIN_SENDS_TO_JUDGE, PILOT_SITES, PILOT_TARGETS, chatModes,
  judgeSpeed, msText, pct, type ChatMode, type PilotReport, type PilotSite, type Verdict,
} from "@/lib/chat-switches";
import { addPilotMember, removePilotMember, resetChatSwitches, saveChatSwitches } from "./actions";

export const metadata = { title: "Chat launch", robots: { index: false } };

// Admin > Chat launch (FLAME PH Chat, Launch phase, 0073): the chat switches, the pilot members and the pilot numbers
// against the owner's targets. Founder and admins only.

const MODE_LABEL: Record<ChatMode, string> = { off: "Off", pilot: "Pilot only", everyone: "Everyone" };
const SAVED: Record<string, { tone: "ok" | "danger"; text: string }> = {
  "1": { tone: "ok", text: "Switches saved. Members get them on the next chat page they open; the database applies them at once." },
  reset: { tone: "ok", text: "Every chat phase is back on for everyone, measuring is off, and every call switch is off." },
  error: { tone: "danger", text: "That didn't save. Please try again." },
};
const ROSTER: Record<string, { tone: "ok" | "danger"; text: string }> = {
  added: { tone: "ok", text: "Added to the pilot." },
  removed: { tone: "ok", text: "Taken out of the pilot. Their earlier numbers stay in the report." },
  missing: { tone: "danger", text: "Please fill in the email or member code, the site and the place." },
  not_found: { tone: "danger", text: "No FLAME PH member has that email or member code." },
  error: { tone: "danger", text: "That didn't save. Is database update 0073 on?" },
};
const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  pass: { label: "Meets target", cls: "bg-ok-soft text-ok" },
  fail: { label: "Misses target", cls: "bg-danger-soft text-danger" },
  wait: { label: "Not enough data yet", cls: "bg-bg-soft text-muted" },
};

type Member = { user_id: string; site: PilotSite; place: string; added_at: string; removed_at: string | null };
type Complaint = { id: number; user_id: string; code: string; note: string | null; created_at: string };

const dateText = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function ChatLaunchPage({ searchParams }: { searchParams: Promise<{ saved?: string; roster?: string; all?: string }> }) {
  const sp = await searchParams;
  const { db } = await adminContext(["super_admin", "admin"]);
  const pilotOnly = sp.all !== "1";
  const [{ data: row }, roster, complaintsRes] = await Promise.all([
    db.from("settings").select("value").eq("key", "chat_switches").maybeSingle(),
    db.from("chat_pilot_members").select("user_id, site, place, added_at, removed_at").order("added_at"),
    db.from("chat_pilot_events").select("id, user_id, code, note, created_at").eq("kind", "complaint").order("created_at", { ascending: false }).limit(20),
  ]);
  const ready = !roster.error;
  const modes = chatModes(row?.value);
  // 0074 adds the four call keys to the switch row; before it, the call switches can't be saved.
  const callsReady = !!row?.value && typeof row.value === "object" && "voice_calls" in (row.value as Record<string, unknown>);
  const members = (roster.data ?? []) as Member[];
  const active = members.filter((m) => !m.removed_at);
  // The pilot runs from the first person added; before anyone is added, the last 14 days.
  const from = members.length ? members[0].added_at : new Date(Date.now() - 14 * 864e5).toISOString();
  const to = new Date(Date.now() + 60_000).toISOString();
  const rep = ready ? await db.rpc("chat_pilot_report", { p_from: from, p_to: to, p_pilot_only: pilotOnly }) : null;
  const r = (rep?.data ?? null) as PilotReport | null;
  const speed = r ? judgeSpeed(r) : { share: null, verdict: "wait" as Verdict };
  const names = members.length
    ? new Map(((await db.from("profiles").select("id, full_name").in("id", members.map((m) => m.user_id))).data ?? []).map((p) => [p.id as string, (p.full_name as string) || "Member"]))
    : new Map<string, string>();
  const siteOf = new Map(members.map((m) => [m.user_id, m]));
  const complaints = (complaintsRes.data ?? []) as Complaint[];
  const days = Math.max(0, Math.floor((Date.now() - new Date(from).getTime()) / 864e5));

  return (
    <div className="max-w-3xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold text-primary">Chat launch</h1>
        <p className="text-sm text-muted">Turn each part of FLAME PH Chat off, on for the pilot only, or on for everyone, without a new version of the website. Old messages are never deleted by a switch. Every change goes in the audit log.</p>
      </header>
      {!ready && <Notice tone="warn">These switches need database update 0073 (not on yet). Until then every chat phase stays on for everyone, as today.</Notice>}

      <section id="switches" className="card scroll-mt-24 space-y-3 p-4 sm:p-5" aria-labelledby="sw-h">
        <h2 id="sw-h" className="text-lg font-bold">Switches</h2>
        {sp.saved && SAVED[sp.saved] && <div role="status"><Notice tone={SAVED[sp.saved].tone}>{SAVED[sp.saved].text}</Notice></div>}
        <form action={saveChatSwitches} className="space-y-3">
          {CHAT_SWITCH_NAMES.map((k) => (
            <SwitchRow key={k} name={k} phase={CHAT_SWITCHES[k].phase} label={CHAT_SWITCHES[k].label} off={CHAT_SWITCHES[k].off} mode={modes[k]} disabled={!ready} />
          ))}
          <div id="calls" className="scroll-mt-24 space-y-3 border-t border-line pt-3">
            <h3 className="font-bold">Calls (Phase 7)</h3>
            <p className="text-sm text-muted">All start <strong>Off</strong>. Calls are only between two people who already chat. Video and group calls are locked until you approve the higher-tier rules and the cost.</p>
            {!callsReady && <Notice tone="warn">These need database update 0074 (not on yet). Until then every call switch stays off.</Notice>}
            {CALL_SWITCH_NAMES.map((k) => (
              <SwitchRow key={k} name={k} phase={CALL_SWITCHES[k].phase} label={CALL_SWITCHES[k].label} off={CALL_SWITCHES[k].off} note={CALL_SWITCHES[k].note}
                mode={modes[k]} disabled={!ready || !callsReady} locked={CALL_SWITCHES[k].locked} />
            ))}
          </div>
          <button className="btn btn-primary min-h-12 w-full sm:w-auto" disabled={!ready}>Save switches</button>
        </form>
        <form action={resetChatSwitches} className="border-t border-line pt-3">
          <p className="mb-2 text-sm text-muted">Something wrong after a change? This puts every chat phase back on for everyone, stops measuring and turns every call switch off.</p>
          <button className="btn btn-outline min-h-12 w-full sm:w-auto" disabled={!ready}>Turn everything back to today</button>
        </form>
      </section>

      <section id="roster" className="card scroll-mt-24 space-y-3 p-4 sm:p-5" aria-labelledby="roster-h">
        <h2 id="roster-h" className="text-lg font-bold">Pilot members ({active.length})</h2>
        <p className="text-sm text-muted">One FLAME chapter, one MarketplacePH store, one Manager&apos;s Pizza branch and one NegosyoDepot supplier. Add the people from each who will chat during the two weeks. They see a note on Messages saying they are in the pilot.</p>
        {sp.roster && ROSTER[sp.roster] && <div role="status"><Notice tone={ROSTER[sp.roster].tone}>{ROSTER[sp.roster].text}</Notice></div>}
        {members.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {members.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold">{names.get(m.user_id) ?? "Member"}</span>
                  <span className="block text-sm text-muted">{PILOT_SITES[m.site]} · {m.place}{m.removed_at ? ` · taken out ${dateText(m.removed_at)}` : ""}</span>
                </span>
                {!m.removed_at && (
                  <form action={removePilotMember}><input type="hidden" name="id" value={m.user_id} />
                    <button className="btn btn-outline min-h-12 px-3 text-sm">Take out</button></form>
                )}
              </li>
            ))}
          </ul>
        )}
        <form action={addPilotMember} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label" htmlFor="who">Email or FLAME PH member code</label>
            <input id="who" name="who" required maxLength={200} className="input min-h-12 text-[16px]" placeholder="ana@example.com or FP-000123" autoComplete="off" /></div>
          <div><label className="label" htmlFor="site">Pilot group</label>
            <select id="site" name="site" required className="input min-h-12 text-[16px]">
              {(Object.keys(PILOT_SITES) as PilotSite[]).map((s) => <option key={s} value={s}>{PILOT_SITES[s]}</option>)}
            </select></div>
          <div><label className="label" htmlFor="place">Which one</label>
            <input id="place" name="place" required minLength={2} maxLength={80} className="input min-h-12 text-[16px]" placeholder="FLAME Batangas chapter" /></div>
          <button className="btn btn-primary min-h-12 sm:col-span-2" disabled={!ready}>Add to the pilot</button>
        </form>
      </section>

      <section id="numbers" className="card scroll-mt-24 space-y-3 p-4 sm:p-5" aria-labelledby="num-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="num-h" className="text-lg font-bold">Pilot numbers</h2>
          <Link href={pilotOnly ? "/admin/chat-launch?all=1#numbers" : "/admin/chat-launch#numbers"} className="inline-flex min-h-12 items-center text-sm font-semibold text-primary underline">
            {pilotOnly ? "Include members outside the pilot" : "Pilot members only"}
          </Link>
        </div>
        <p className="text-sm text-muted">Since {dateText(from)} ({days} {days === 1 ? "day" : "days"}). {modes.metrics === "off" ? "Measuring is off: turn \"Pilot measuring\" to Pilot only to start." : `Measuring is on (${MODE_LABEL[modes.metrics]}).`} Speed is judged after {MIN_SENDS_TO_JUDGE} timed messages.</p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          <Row what="Messages back on the live connection within 2 seconds" target={pct(PILOT_TARGETS.under2s)} v={speed.verdict}
            now={r ? `${pct(speed.share)} of ${r.arrivals} timed messages` : "–"}
            more={r ? `Half within ${msText(r.p50)}; 95 in 100 within ${msText(r.p95)}${r.no_echo ? `; ${r.no_echo} never came back live` : ""}.` : undefined} />
          <Row what={"Sends that showed \"Didn't send\""} target="as few as possible" now={r ? String(r.failed) : "–"}
            more={r && Object.keys(r.failed_codes).length ? `Why: ${Object.entries(r.failed_codes).map(([k, n]) => `${k.replace(/_/g, " ")} ${n}`).join(", ")}.` : undefined} />
          <Row what="Unread number agrees with the chat list" target="every time" v={!r || !r.unread_checks ? "wait" : r.unread_mismatch === 0 ? "pass" : "fail"}
            now={r ? `${r.unread_mismatch} mismatch${r.unread_mismatch === 1 ? "" : "es"} in ${r.unread_checks} checks` : "–"} />
          <Row what="Complaints" target="read every one" now={r ? String(r.complaints) : "–"} />
          <Row what="Lost messages in the drop-signal test" target={String(PILOT_TARGETS.lostInDropTest)} now="Tested by a person on two phones (pilot plan, step 4). Write the result in the pilot sheet." />
          <Row what="Members who finish the three tasks without help" target="9 in 10" now="Watched and written down by the pilot lead (pilot plan, step 5)." />
        </ul>
        <h3 className="pt-2 font-bold">Latest complaints</h3>
        {complaints.length === 0 ? <p className="text-sm text-muted">None yet.</p> : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {complaints.map((c) => (
              <li key={c.id} className="px-3 py-2 text-sm">
                <span className="font-semibold">{COMPLAINT_REASONS[c.code as keyof typeof COMPLAINT_REASONS] ?? c.code}</span>
                <span className="text-muted"> · {dateText(c.created_at)} · {siteOf.get(c.user_id) ? `${PILOT_SITES[siteOf.get(c.user_id)!.site]}, ${names.get(c.user_id) ?? "member"}` : "member outside the pilot"}</span>
                {c.note && <span className="mt-1 block whitespace-pre-wrap break-words">“{c.note}”</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2 p-4 sm:p-5" aria-labelledby="undo-h">
        <h2 id="undo-h" className="text-lg font-bold">If something goes wrong</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Switch the part that misbehaves to <strong>Off</strong> above, or tap <strong>Turn everything back to today</strong>. No redeploy. Messages already sent stay where they are.</li>
          <li>The old inboxes on MarketplacePH, Manager&apos;s Pizza and NegosyoDepot keep working whatever these switches say: each site keeps its own messages.</li>
          <li>Still wrong? Ask the developer to undo the pull request, then run the undo file for database update 0073 (it saves a copy of the pilot numbers first). The full steps are in docs/CHAT_LAUNCH.md.</li>
        </ol>
      </section>
    </div>
  );
}

function SwitchRow({ name, phase, label, off, note, mode, disabled, locked = false }: {
  name: string; phase: string; label: string; off: string; note?: string; mode: ChatMode; disabled: boolean; locked?: boolean;
}) {
  return (
    <fieldset className={`rounded-xl border p-3 ${locked ? "border-dashed border-line bg-bg-soft" : "border-line"}`}>
      <legend className="px-1 text-xs font-bold uppercase text-muted">{phase}</legend>
      <p className="font-semibold">{label}{locked && <span className="ml-2 inline-block rounded-full bg-bg px-2 py-0.5 text-xs font-bold text-muted ring-1 ring-line">Locked</span>}</p>
      <p className="mt-1 text-sm text-muted"><strong>When off:</strong> {off}</p>
      {note && <p className="mt-1 text-sm">{note}</p>}
      <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
        {(["off", "pilot", "everyone"] as const).map((m) => (
          <label key={m} className={`flex min-h-12 items-center justify-center rounded-xl border border-line px-1 text-center text-sm font-semibold leading-tight has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-flame ${locked && m !== "off" ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
            <input type="radio" name={`sw_${name}`} value={m} defaultChecked={(locked ? "off" : mode) === m} className="sr-only" disabled={disabled || (locked && m !== "off")} />
            {MODE_LABEL[m]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Row({ what, target, now, more, v }: { what: string; target: string; now: string; more?: string; v?: Verdict }) {
  return (
    <li className="space-y-1 px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="font-semibold">{what}</span>
        {v && <Badge v={v} />}
      </div>
      <p className="text-sm"><span className="text-muted">Target:</span> {target} <span className="text-muted">· Now:</span> {now}</p>
      {more && <p className="text-xs text-muted">{more}</p>}
    </li>
  );
}

function Badge({ v }: { v: Verdict }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${VERDICT[v].cls}`}>{VERDICT[v].label}</span>;
}
