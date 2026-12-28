import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { Notice } from "@/components/ui";
import {
  CALL_SWITCHES, CALL_SWITCH_NAMES, CHAT_MODES, CHAT_SWITCHES, CHAT_SWITCH_NAMES, COMPLAINT_REASONS, MIN_SENDS_TO_JUDGE, PILOT_SITES, PILOT_TARGETS, chatModes,
  isLockedSwitch, modesFor, paidRulesReady,
  judgeSpeed, msText, pct, type ChatMode, type PilotReport, type PilotSite, type Verdict,
} from "@/lib/chat-switches";
import { addPilotMember, removePilotMember, resetChatSwitches, saveChatSwitches, saveRelayCap } from "./actions";
import { RelayTest } from "@/components/admin/RelayTest";
import { VideoServiceTest } from "@/components/admin/VideoServiceTest";
import { SpendMeter } from "@/components/admin/SpendMeter";
import { relayConfigured, type RelayNumbers } from "@/lib/call-relay-server";
import { RELAY_ENV } from "@/lib/call-relay";
import { ROLE_LABELS } from "@/lib/moderation";
import { ScrollIntoView } from "@/components/admin/ScrollIntoView";
import { PICKER_LIMIT, cleanSearch, pickerRows, type PickerProfile } from "@/lib/pilot-picker";

export const metadata = { title: "Chat launch", robots: { index: false } };

// Admin > Chat launch (FLAME PH Chat, Launch phase, 0073): the chat switches, the pilot members and the pilot numbers
// against the owner's targets. Founder and admins only.

const MODE_LABEL: Record<ChatMode, string> = { off: "Off", pilot: "Pilot only", everyone: "Everyone", paid: "Paid members" };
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

const CAP: Record<string, { tone: "ok" | "warn"; text: string }> = {
  saved: { tone: "ok", text: "Cap saved. It is in the audit log." },
  bad: { tone: "warn", text: "Please type the cap in pesos, for example 500." },
  error: { tone: "warn", text: "The cap could not be saved. Please try again." },
  needs0077: { tone: "warn", text: "The cap needs database update 0077 first." },
  why: { tone: "warn", text: "Please say why you are changing the cap (at least 5 letters). It is saved in the audit log." },
};

const dateText = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function ChatLaunchPage({ searchParams }: { searchParams: Promise<{ saved?: string; roster?: string; all?: string; pq?: string; from?: string; cap?: string }> }) {
  const sp = await searchParams;
  const { db } = await adminContext(["super_admin", "admin"]);
  const pilotOnly = sp.all !== "1";
  const [{ data: rows }, roster, complaintsRes] = await Promise.all([
    db.from("settings").select("key, value").in("key", ["chat_switches", "paid_call_rules"]),
    db.from("chat_pilot_members").select("user_id, site, place, added_at, removed_at").order("added_at"),
    db.from("chat_pilot_events").select("id, user_id, code, note, created_at").eq("kind", "complaint").order("created_at", { ascending: false }).limit(20),
  ]);
  const ready = !roster.error;
  const row = (rows ?? []).find((x) => x.key === "chat_switches") ?? null;
  // 0080 adds the "paid_call_rules" row; until then video and group calls stay locked off.
  const paidReady = paidRulesReady(Object.fromEntries((rows ?? []).map((x) => [x.key, x.value])));
  const modes = chatModes(row?.value, paidReady);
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

  // Pick from the member list (one tap): admins first, each labelled Founder, Admin or Member. Server key, admin only,
  // like Admin > Members; only names, member codes, cities, emails and roles are read, never any chat.
  const pq = cleanSearch(sp.pq);
  let pickQuery = db.from("profiles").select("id, full_name, member_code, city, status").order("full_name").limit(PICKER_LIMIT);
  if (pq) pickQuery = pickQuery.or(`full_name.ilike.%${pq}%,member_code.ilike.%${pq}%,city.ilike.%${pq}%`);
  const [{ data: pickProfiles }, { data: pickRoles }, pickUsers] = await Promise.all([
    pickQuery, db.from("roles").select("user_id, role").limit(1000), db.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const emailOf = new Map((pickUsers.data?.users ?? []).map((u) => [u.id, u.email ?? null]));
  // Admins are always listed (even when the search doesn't match them), so the team is one tap away.
  let profilesForPicker = (pickProfiles ?? []) as PickerProfile[];
  const adminIds = [...new Set((pickRoles ?? []).filter((x) => x.role === "super_admin" || x.role === "admin").map((x) => x.user_id as string))];
  const emailHit = pq && pq.includes("@") ? (pickUsers.data?.users ?? []).filter((u) => (u.email ?? "").toLowerCase().includes(pq.toLowerCase())).map((u) => u.id) : [];
  const extra = [...adminIds.filter(() => !pq), ...emailHit].filter((id) => !profilesForPicker.some((x) => x.id === id));
  if (extra.length) {
    const { data } = await db.from("profiles").select("id, full_name, member_code, city, status").in("id", extra.slice(0, 50));
    profilesForPicker = [...profilesForPicker, ...((data ?? []) as PickerProfile[])];
  }
  const picks = pickerRows(profilesForPicker, (pickRoles ?? []) as { user_id: string; role: string }[], emailOf, new Set(active.map((m) => m.user_id)), ROLE_LABELS);
  const rosterNote = sp.roster && ROSTER[sp.roster] ? ROSTER[sp.roster] : null;

  // Call helper (Phase 7 Step 7): numbers only (how many calls, how many minutes), never who called whom.
  const [{ data: relayRaw, error: relayErr }, { data: relayMonths }] = await Promise.all([
    db.rpc("call_relay_state"), db.from("call_relay_months").select("month, direct_calls, relay_calls, relay_seconds").order("month", { ascending: false }).limit(3),
  ]);
  const relay = !relayErr && relayRaw && typeof relayRaw === "object" && "used_php" in relayRaw ? (relayRaw as RelayNumbers) : null;
  const helperSet = relayConfigured();
  const capNote = sp.cap && CAP[sp.cap] ? CAP[sp.cap] : null;
  // Step 8: the last cap changes, with who and why (from the audit log; admin only).
  const { data: capLog } = await db.from("audit_log").select("actor_id, detail, created_at").eq("action", "call_relay_cap").order("created_at", { ascending: false }).limit(5);
  const capActors = (capLog ?? []).length
    ? new Map(((await db.from("profiles").select("id, full_name").in("id", [...new Set((capLog ?? []).map((r) => r.actor_id as string).filter(Boolean))])).data ?? []).map((p) => [p.id as string, (p.full_name as string) || "Admin"]))
    : new Map<string, string>();
  const capChanges = (capLog ?? []).map((r) => {
    const d = (r.detail ?? {}) as { before?: { cap_php?: number }; after?: { cap_php?: number }; why?: string };
    return { when: dateText(r.created_at as string), who: capActors.get(r.actor_id as string) ?? "Admin", from: d.before?.cap_php, to: d.after?.cap_php, why: d.why ?? "(no reason given)" };
  });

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
            <p className="text-sm text-muted">All start <strong>Off</strong>. Calls are only between two people who already chat. Video and group calls are only for paid members: their choices are Off, Pilot only (pilot list and paid) and <strong>Paid members</strong> (on by itself for every paid member). Never Everyone. Every call screen says &quot;Encrypted in transit&quot;.</p>
            {!paidReady && <Notice tone="warn">Video and group calls need database update 0080 (not on yet). Until then they stay locked Off.</Notice>}
            {!callsReady && <Notice tone="warn">These need database update 0074 (not on yet). Until then every call switch stays off.</Notice>}
            {CALL_SWITCH_NAMES.map((k) => (
              <SwitchRow key={k} name={k} phase={CALL_SWITCHES[k].phase} label={CALL_SWITCHES[k].label} off={CALL_SWITCHES[k].off} note={CALL_SWITCHES[k].note}
                mode={modes[k]} disabled={!ready || !callsReady} locked={isLockedSwitch(k, paidReady)} modes={modesFor(k)} />
            ))}
          </div>
          <button className="btn btn-primary min-h-12 w-full sm:w-auto" disabled={!ready}>Save switches</button>
        </form>
        <form action={resetChatSwitches} className="border-t border-line pt-3">
          <p className="mb-2 text-sm text-muted">Something wrong after a change? This puts every chat phase back on for everyone, stops measuring and turns every call switch off.</p>
          <button className="btn btn-outline min-h-12 w-full sm:w-auto" disabled={!ready}>Turn everything back to today</button>
        </form>
      </section>

      <section id="helper" className="card scroll-mt-24 space-y-3 p-4 sm:p-5" aria-labelledby="helper-h" data-spend-card>
        <h2 id="helper-h" className="text-lg font-bold">Call spending (Cloudflare call helper)</h2>
        <p className="text-sm text-muted">The call helper (a rented relay) carries a call only when two phones can&apos;t reach each other directly. Phone-to-phone calls cost nothing. Admins are warned at 50%, 75% and 90% of the cap. At the cap, no new call uses the helper until next month; phone-to-phone calls and text chat keep working. If the numbers are missing, the helper is paused to be safe.</p>
        {capNote && <div role="status"><Notice tone={capNote.tone}>{capNote.text}</Notice></div>}
        {!relay && <Notice tone="warn">This needs database update 0077 (not on yet). Until then the helper is never used.</Notice>}
        {relay && <SpendMeter used={relay.used_php} cap={relay.cap_php} pct={relay.pct ?? (relay.cap_php > 0 ? (relay.used_php / relay.cap_php) * 100 : 100)} state={relay.state} warned={relay.warned_steps ?? {}} />}
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="rounded-lg border border-line p-3"><dt className="text-muted">Cloudflare settings on the website</dt>
            <dd className="font-semibold" data-helper-settings={helperSet ? "set" : "missing"}>{helperSet ? "✅ Both filled in" : "❌ Missing"}</dd>
            <dd className="mt-1 text-xs text-muted">{RELAY_ENV.keyId} and {RELAY_ENV.token}, in Vercel &gt; flameph-web2 &gt; Settings &gt; Environment Variables. Values are never shown here.</dd></div>
          <div className="rounded-lg border border-line p-3"><dt className="text-muted">Helper use this month</dt>
            <dd className="font-semibold" data-helper-minutes>{relay ? `${Number(relay.relay_minutes).toLocaleString("en-PH")} minutes · about ${Number(relay.gb).toLocaleString("en-PH")} GB` : "—"}</dd>
            <dd className="mt-1 text-xs text-muted">Counted from our own call records, including calls still going on.</dd></div>
          <div className="rounded-lg border border-line p-3"><dt className="text-muted">Answered calls this month</dt>
            <dd className="font-semibold" data-helper-share>{relay ? `${relay.direct_calls} phone to phone · ${relay.relay_calls} through the helper` : "—"}</dd>
            <dd className="mt-1 text-xs text-muted">{relay && relay.direct_calls + relay.relay_calls > 0 ? `${Math.round((relay.relay_calls / (relay.direct_calls + relay.relay_calls)) * 100)}% needed the helper` : "No answered calls yet."}</dd></div>
          <div className="rounded-lg border border-line p-3"><dt className="text-muted">How the cost is estimated</dt>
            <dd className="mt-1 text-xs text-muted">Helper minutes × 100 kbit/s × 2 phones, at Cloudflare&apos;s USD 0.05 per GB and ₱60 per USD. It ignores Cloudflare&apos;s free 1,000 GB a month, so the real bill should be lower (often ₱0). Check the real use in your Cloudflare dashboard.</dd></div>
        </dl>
        {(relayMonths ?? []).length > 1 && (
          <p className="text-xs text-muted">Earlier months: {(relayMonths ?? []).slice(1).map((m) => `${String(m.month).slice(0, 7)}: ${m.direct_calls} direct, ${m.relay_calls} helper`).join(" · ")}</p>
        )}
        <form action={saveRelayCap} className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-sm"><span className="font-semibold">Monthly cap (₱)</span>
            <input name="cap_php" inputMode="decimal" defaultValue={relay ? String(relay.cap_php) : "500"} className="input min-h-12 w-full" disabled={!relay} aria-describedby="cap-help" /></label>
          <label className="grid gap-1 text-sm"><span className="font-semibold">Why are you changing it?</span>
            <input name="why" required minLength={5} maxLength={200} placeholder="e.g. More members in the pilot" className="input min-h-12 w-full" disabled={!relay} /></label>
          <button className="btn btn-primary min-h-12" disabled={!relay}>Save cap</button>
          <p id="cap-help" className="text-xs text-muted sm:col-span-3">Only the founder and admins can change this. Every change is saved with who changed it and why. 0 = never use the helper.</p>
        </form>
        {capChanges.length > 0 && (
          <div className="text-sm" data-cap-log>
            <h3 className="font-semibold">Last cap changes</h3>
            <ul className="mt-1 space-y-1">
              {capChanges.map((c, i) => (
                <li key={i} className="rounded-lg border border-line px-3 py-2 text-xs"><strong>{c.when}</strong> · {c.who}: ₱{c.from ?? "?"} → ₱{c.to ?? "?"} · &quot;{c.why}&quot;</li>
              ))}
            </ul>
          </div>
        )}
        <div className="border-t border-line pt-3">
          <p className="mb-2 text-sm text-muted">Check the helper works: this connects two test lines inside this browser through the helper (no microphone, no other person).</p>
          <RelayTest />
        </div>
        <div className="border-t border-line pt-3" id="video-service">
          <p className="mb-2 text-sm text-muted">Check the paid video and group call service (Cloudflare Serverless SFU): this asks Cloudflare to open one empty session with the two video settings. No camera, no microphone, and nothing turns on for members.</p>
          <VideoServiceTest />
        </div>
      </section>

      <section id="roster" className="card scroll-mt-24 space-y-3 p-4 sm:p-5" aria-labelledby="roster-h">
        <h2 id="roster-h" className="text-lg font-bold">Pilot members ({active.length})</h2>
        <p className="text-sm text-muted">One FLAME chapter, one MarketplacePH store, one Manager&apos;s Pizza branch and one NegosyoDepot supplier. Add the people from each who will chat during the two weeks. They see a note on Messages saying they are in the pilot.</p>
        {rosterNote && sp.from !== "list" && <div role="status"><Notice tone={rosterNote.tone}>{rosterNote.text}</Notice></div>}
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
        <p className="text-sm"><a href="#picker" className="font-semibold text-primary underline">Or pick people from the member list</a></p>
      </section>

      <section id="picker" className="card scroll-mt-24 space-y-3 p-4 sm:p-5" aria-labelledby="picker-h">
        <h2 id="picker-h" className="text-lg font-bold">Pick from the member list</h2>
        <p className="text-sm text-muted">Admins are at the top. Choose the pilot group once, then tap <strong>Add</strong> next to each person.</p>
        {rosterNote && sp.from === "list" && <><ScrollIntoView id="picker" /><div role="status"><Notice tone={rosterNote.tone}>{rosterNote.text}</Notice></div></>}
        <form className="flex flex-col gap-2 sm:flex-row" action="/admin/chat-launch#picker">
          <input name="pq" defaultValue={pq} placeholder="Search name, email, member code or city" aria-label="Search members" className="input min-h-12 min-w-0 flex-1 text-[16px]" />
          <button className="btn btn-outline min-h-12 w-full sm:w-auto">Search</button>
          {pq && <Link href="/admin/chat-launch#picker" className="btn btn-outline min-h-12 w-full sm:w-auto">Show all</Link>}
        </form>
        <form action={addPilotMember} className="space-y-3">
          {/* Pressing Enter in a box below must not add the first person: the form's first button is a disabled one. */}
          <button type="submit" disabled hidden aria-hidden="true" tabIndex={-1} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="pick-site">Pilot group</label>
              <select id="pick-site" name="site" required className="input min-h-12 text-[16px]">
                {(Object.keys(PILOT_SITES) as PilotSite[]).map((s) => <option key={s} value={s}>{PILOT_SITES[s]}</option>)}
              </select></div>
            <div><label className="label" htmlFor="pick-place">Which one</label>
              <input id="pick-place" name="place" required minLength={2} maxLength={80} defaultValue="Call test" className="input min-h-12 text-[16px]" /></div>
          </div>
          {picks.length === 0 ? <p className="text-sm text-muted">No member matches that search.</p> : (
            <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Members">
              {picks.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1">
                      <span className="font-semibold">{m.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${m.level === "Member" ? "bg-bg-soft text-muted" : "bg-primary text-white"}`}>{m.level}</span>
                      {m.roles.map((r) => <span key={r} className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">{r}</span>)}
                      {m.inPilot && <span className="rounded-full bg-ok-soft px-2 py-0.5 text-xs font-bold text-ok">In the pilot</span>}
                      {!m.canAdd && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-bold capitalize text-danger">{m.status}</span>}
                    </span>
                    <span className="block truncate text-sm text-muted">{[m.email, m.code, m.city].filter(Boolean).join(" · ") || "No email or code"}</span>
                  </span>
                  {m.inPilot
                    ? <span className="shrink-0 text-sm font-semibold text-ok">Added ✓</span>
                    : <button name="pick" value={m.id} disabled={!ready || !m.canAdd} aria-label={`Add ${m.name} to the pilot`}
                        className="btn btn-primary min-h-12 shrink-0 px-4 text-sm disabled:opacity-50">Add</button>}
                </li>
              ))}
            </ul>
          )}
          {picks.length >= PICKER_LIMIT && <p className="text-sm text-muted">Showing the first {PICKER_LIMIT}. Search to find someone else.</p>}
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

function SwitchRow({ name, phase, label, off, note, mode, disabled, locked = false, modes = CHAT_MODES }: {
  name: string; phase: string; label: string; off: string; note?: string; mode: ChatMode; disabled: boolean; locked?: boolean; modes?: readonly ChatMode[];
}) {
  return (
    <fieldset className={`rounded-xl border p-3 ${locked ? "border-dashed border-line bg-bg-soft" : "border-line"}`}>
      <legend className="px-1 text-xs font-bold uppercase text-muted">{phase}</legend>
      <p className="font-semibold">{label}{locked && <span className="ml-2 inline-block rounded-full bg-bg px-2 py-0.5 text-xs font-bold text-muted ring-1 ring-line">Locked</span>}</p>
      <p className="mt-1 text-sm text-muted"><strong>When off:</strong> {off}</p>
      {note && <p className="mt-1 text-sm">{note}</p>}
      <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
        {modes.map((m) => (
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
