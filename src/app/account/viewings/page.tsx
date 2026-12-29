import Link from "next/link";
import { startConversation } from "@/app/account/message-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { PROPERTIES_PATH, manilaToday, propertyPath } from "@/lib/properties";
import { createAdminClient } from "@/lib/supabase/server";
import { AHEAD_DAYS, BUYER_TIPS, FIRST_TIME, KEEP_DAYS, LAST_TIME, TEXT_MAX, addDays, isOpen, statusText, whenText } from "@/lib/viewings";
import { VIEWINGS_PATH, myViewings, type Viewing } from "@/lib/viewings-server";
import { answerViewing } from "./actions";

export const metadata = { title: "My property viewings", robots: { index: false } };

const OK: Record<string, string> = { asked: "Sent. You get a notice here when the viewing is confirmed.", confirm: "Confirmed. The buyer knows, and you both get a reminder.", offer: "Sent. The buyer can accept the new day or cancel.", decline: "The buyer was told.", accept: "Confirmed. You both get a reminder.", cancel: "Cancelled. The other person was told." };
const ERR: Record<string, string> = { time: "Please choose a time from 6 AM to 7 PM.", day: `Please choose a day from today up to ${AHEAD_DAYS} days from now.`, changed: "This viewing changed while you were looking. Please check it again.", failed: "That did not save. Please try again." };
const TONE = { info: "bg-primary-soft text-primary", ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", muted: "bg-bg-soft text-muted" } as const;
const INPUT = "input mt-1 min-h-12 w-full text-base font-normal";

function HostForm({ v, today, move }: { v: Viewing; today: string; move: "confirm" | "offer" }) {
  return (
    <form action={answerViewing} className="space-y-3 pb-4">
      <input type="hidden" name="viewing" value={v.id} />
      <div className={move === "offer" ? "grid gap-3 sm:grid-cols-2" : ""}>
        {move === "offer" && <label className="label block">Day<input type="date" name="day" required min={today} max={addDays(today, AHEAD_DAYS)} defaultValue={v.day} className={INPUT} /></label>}
        <label className="label block">Time<input type="time" name="at" required min={FIRST_TIME} max={LAST_TIME} defaultValue={v.at ?? (v.part === "morning" ? "09:00" : "14:00")} className={INPUT} /></label>
      </div>
      <label className="label block">Where to meet<input name="place" required maxLength={TEXT_MAX} defaultValue={v.place ?? ""} placeholder="Example: Guard house, main gate" className={INPUT} /></label>
      <label className="label block">Message to the buyer (optional)<textarea name="say" rows={2} maxLength={TEXT_MAX} className="input mt-1 w-full text-base font-normal" /></label>
      <SubmitButton name="move" value={move} className="btn btn-primary min-h-12 w-full sm:w-auto">{move === "confirm" ? "Confirm this viewing" : "Offer this day"}</SubmitButton>
    </form>
  );
}

function Card({ v, me, name, today, sameDay }: { v: Viewing; me: "host" | "buyer"; name: string; today: string; sameDay: number }) {
  const st = statusText(v.status, me, v.endedBy, v.day, today), live = isOpen(v.status) && v.day >= today;
  return (
    <li id={`v-${v.id}`} className="card scroll-mt-24 p-4" data-viewing={v.status}>
      <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-lg font-bold">{whenText(v)}</p><span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[st.tone]}`} data-status>{st.text}</span></div>
      <p className="mt-1 [overflow-wrap:anywhere]"><Link href={propertyPath(v.code)} className="font-semibold text-primary underline">{v.code}</Link> · {me === "host" ? <>for <b>{v.name ?? "a buyer"}</b></> : <>with <b>{name}</b></>}</p>
      {me === "host" && v.note && <p className="mt-2 whitespace-pre-line rounded-xl bg-bg-soft p-3 [overflow-wrap:anywhere]"><span className="text-sm text-muted">Their note: </span>{v.note}</p>}
      {v.place && v.status !== "declined" && <p className="mt-2 [overflow-wrap:anywhere]" data-place><span className="text-sm text-muted">Where to meet: </span><b>{v.place}</b></p>}
      {v.say && <p className="mt-2 whitespace-pre-line rounded-xl bg-bg-soft p-3 [overflow-wrap:anywhere]"><span className="text-sm text-muted">{me === "host" ? "Your message: " : "Message: "}</span>{v.say}</p>}
      {me === "host" && live && sameDay > 0 && <p className="mt-2 text-sm font-semibold text-warn">You have {sameDay} other confirmed {sameDay === 1 ? "viewing" : "viewings"} that day.</p>}

      {live && me === "buyer" && v.status === "offered" && <form action={answerViewing} className="mt-3"><input type="hidden" name="viewing" value={v.id} /><SubmitButton name="move" value="accept" className="btn btn-primary min-h-12 w-full sm:w-auto">Accept this day</SubmitButton></form>}
      {live && me === "host" && v.status === "asked" && <details open className="mt-3 rounded-xl border border-line px-4"><summary className="flex min-h-12 cursor-pointer items-center font-bold text-primary">Confirm this day</summary><HostForm v={v} today={today} move="confirm" /></details>}
      {live && me === "host" && <details className="mt-2 rounded-xl border border-line px-4"><summary className="flex min-h-12 cursor-pointer items-center font-bold text-primary">Offer another day or time</summary><HostForm v={v} today={today} move="offer" /></details>}
      {(live || v.status === "done") && (
        <div className="mt-3 flex flex-wrap gap-2">
          {me === "host" && v.mobile && <><a href={`tel:${v.mobile}`} className="btn btn-outline min-h-12 flex-1 sm:flex-none">Call</a><a href={`sms:${v.mobile}`} className="btn btn-outline min-h-12 flex-1 sm:flex-none">Text</a></>}
          <form action={startConversation} className="flex-1 sm:flex-none"><input type="hidden" name="member_id" value={me === "host" ? v.buyer : v.host} /><SubmitButton pendingText="Opening…" className="btn btn-outline min-h-12 w-full">Chat</SubmitButton></form>
        </div>
      )}
      {live && me === "host" && v.status === "asked" && <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted underline">I can&apos;t show this property</summary>
        <form action={answerViewing} className="space-y-3 pb-2"><input type="hidden" name="viewing" value={v.id} /><label className="label block">Tell the buyer why<input name="say" required maxLength={TEXT_MAX} placeholder="Example: It was reserved this week." className={INPUT} /></label><SubmitButton name="move" value="decline" className="btn btn-outline min-h-12">Tell the buyer</SubmitButton></form></details>}
      {live && (me === "buyer" || v.status !== "asked") && <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted underline">Cancel this viewing</summary>
        <form action={answerViewing} className="pb-2"><input type="hidden" name="viewing" value={v.id} /><p className="text-[15px]">The other person is told right away.</p><SubmitButton name="move" value="cancel" className="btn btn-outline mt-2 min-h-12">Yes, cancel it</SubmitButton></form></details>}
      {me === "buyer" && ["declined", "cancelled", "lapsed"].includes(v.status) && <Link href={`${propertyPath(v.code)}#viewing`} className="mt-1 inline-flex min-h-11 items-center font-semibold text-primary underline">Ask for another day</Link>}
      {me === "host" && v.status === "done" && <Link href="/account/follow-ups" className="mt-1 inline-flex min-h-11 items-center font-semibold text-primary underline">Set when to contact them next</Link>}
    </li>
  );
}

/** Viewings this member asked for, and the ones they show as a partner (0087). */
export default async function MyViewings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const [{ user }, sp] = await Promise.all([requireUser(VIEWINGS_PATH), searchParams]);
  const db = createAdminClient(), mine = db ? await myViewings(db, user.id) : null, today = manilaToday();
  if (!mine) return <EmptyState title="Viewings open soon." text="You will pick a day to see a property here. For now, ask your question on the property's page." cta={{ href: PROPERTIES_PATH, label: "See the properties" }} />;
  const live = (v: Viewing) => isOpen(v.status) && v.day >= today;
  // What needs an answer from this person comes first, then the soonest day.
  const order = (list: Viewing[], first: string) => list.filter(live).sort((a, b) => Number(b.status === first) - Number(a.status === first) || `${a.day}${a.at ?? ""}`.localeCompare(`${b.day}${b.at ?? ""}`));
  const past = [...mine.hosting, ...mine.asked].filter((v) => !live(v)).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 30);
  const card = (v: Viewing, me: "host" | "buyer") => <Card key={v.id} v={v} me={me} name={mine.names.get(v.host) ?? "the host"} today={today} sameDay={mine.hosting.filter((x) => x.id !== v.id && x.status === "confirmed" && x.day === v.day).length} />;
  const hosting = order(mine.hosting, "asked"), asked = order(mine.asked, "offered");
  return (
    <div className="max-w-3xl space-y-6">
      <div><h1 className="text-3xl font-extrabold text-primary">My property viewings</h1><p className="mt-2 text-muted">You and the other person each get a reminder the day before at 5 PM, and at 7 AM on the day.</p></div>
      {sp.ok && OK[sp.ok] && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">{OK[sp.ok]}</p>}
      {sp.err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{ERR[sp.err] ?? ERR.failed}</p>}
      {mine.hosting.length > 0 && <section aria-labelledby="hosting" data-hosting><h2 id="hosting" className="text-xl font-extrabold text-primary">People who want to view</h2>
        {hosting.length ? <ul className="mt-3 space-y-3">{hosting.map((v) => card(v, "host"))}</ul> : <p className="card mt-3 p-4 text-muted">No one is waiting.</p>}</section>}
      {(asked.length > 0 || !mine.hosting.length) && <section aria-labelledby="asked" data-asked><h2 id="asked" className="text-xl font-extrabold text-primary">Viewings you asked for</h2>
        {asked.length ? <><ul className="mt-3 space-y-3">{asked.map((v) => card(v, "buyer"))}</ul><ul className="mt-3 list-disc space-y-1 pl-5 text-[15px] text-muted">{BUYER_TIPS.map((t) => <li key={t}>{t}</li>)}</ul></>
          : <div className="card mt-3 p-4"><p className="text-muted">No viewing yet. Open a property and press &quot;Book a viewing&quot;.</p><Link href={PROPERTIES_PATH} className="btn btn-primary mt-3 min-h-12">See the properties</Link></div>}</section>}
      {past.length > 0 && <details data-past><summary className="flex min-h-12 cursor-pointer items-center text-xl font-extrabold text-primary">Past and cancelled ({past.length})</summary><ul className="mt-3 space-y-3">{past.map((v) => card(v, v.host === user.id ? "host" : "buyer"))}</ul></details>}
      <p className="text-sm text-muted">Names, numbers and notes are locked. Only the two people in a viewing can open them, and they are deleted {KEEP_DAYS} days after the viewing day.</p>
    </div>
  );
}
