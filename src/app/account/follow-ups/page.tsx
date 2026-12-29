import Link from "next/link";
import { startConversation } from "@/app/account/message-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { KEEP_DAYS, NOTE_MAX, QUICK_DATES, addDays, dueText, groupFollowups, textMessage, type FollowItem } from "@/lib/followups";
import { FOLLOW_PATH, listFollowups } from "@/lib/followups-server";
import { dayText, isDate, manilaToday, propertyPath } from "@/lib/properties";
import { isPropertyPartner } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";
import { statusText, whenText } from "@/lib/viewings";
import { VIEWINGS_PATH, hostedSoon } from "@/lib/viewings-server";
import { deletePerson, setFollowup, writeDown } from "./actions";

export const metadata = { title: "My follow-ups", robots: { index: false } };

const OK: Record<string, string> = { done: "Finished. You can find this person at the bottom of the list.", added: "Saved. This person is on your list.", deleted: "Deleted." };
const ERR: Record<string, string> = { date: `Please choose a date from today up to ${KEEP_DAYS} days from now.`, name: "Please type the person's name.", mobile: "Please check the mobile number. It should look like 0917 123 4567.", agree: "Please ask the person first, then tick the box.", full: "Your list is full. Delete people you no longer follow up.", failed: "That did not save. Please try again." };

function Card({ i, today, ready, openForm }: { i: FollowItem; today: string; ready: boolean; openForm: boolean }) {
  const due = dueText(i, today), late = Boolean(i.next_on && i.next_on < today);
  return (
    <li className="card p-4" data-follow={i.key}>
      <div className="flex flex-wrap items-start justify-between gap-2"><p className="min-w-0 text-lg font-bold [overflow-wrap:anywhere]">{i.name}</p>
        {!i.done && <span className={`rounded-full px-3 py-1 text-sm font-semibold ${late ? "bg-danger-soft text-danger" : due === "Today" || due === "New" ? "bg-ok-soft text-ok" : "bg-bg-soft text-muted"}`} data-due>{due}</span>}</div>
      <p className="text-[15px] [overflow-wrap:anywhere]">{i.what}{i.property && <> · <Link href={propertyPath(i.property)} className="font-semibold text-primary underline">{i.property}</Link></>}</p>
      {i.next_on && !i.done && <p className="text-sm text-muted">Next: {dayText(i.next_on)}</p>}
      {i.note && <p className="mt-2 whitespace-pre-line rounded-xl bg-bg-soft p-3 [overflow-wrap:anywhere]">{i.note}</p>}
      {!i.done && (i.mobile ? (
        <div className="mt-3 grid grid-cols-2 gap-2"><a href={`tel:${i.mobile}`} className="btn btn-primary min-h-12">Call</a><a href={`sms:${i.mobile}?body=${encodeURIComponent(textMessage(i.name))}`} className="btn btn-outline min-h-12">Text</a></div>
      ) : i.kind === "b" ? <Link href={`/account/buyers/${i.key.slice(2)}`} prefetch={false} className="btn btn-primary mt-3 min-h-12 w-full sm:w-auto">Open details to call</Link>
        : i.chat ? <form action={startConversation} className="mt-3"><input type="hidden" name="member_id" value={i.chat} /><SubmitButton pendingText="Opening…" className="btn btn-primary min-h-12 w-full sm:w-auto">Open chat</SubmitButton></form>
        : i.source === "link" ? <p className="mt-2 text-sm text-muted">You see a first name only, to protect their privacy. The real estate team has their number. If you know this person, message them yourself.</p> : null)}
      {ready && (i.done ? (
        <form action={setFollowup} className="mt-2"><input type="hidden" name="person" value={i.key} /><input type="hidden" name="note" value={i.note} /><SubmitButton name="when" value="again" className="btn btn-outline min-h-12">Follow up again</SubmitButton></form>
      ) : (
        <details open={openForm} className="mt-3 rounded-xl border border-line px-4">
          <summary className="flex min-h-12 cursor-pointer items-center font-bold text-primary">When will you contact them next?</summary>
          <form action={setFollowup} className="space-y-3 pb-4">
            <input type="hidden" name="person" value={i.key} />
            {/* Pressing Enter in the date box uses the first button, so that one is Save. */}
            <button type="submit" name="when" value="date" hidden aria-hidden="true" tabIndex={-1} />
            <label className="label block">Note for yourself (optional)<textarea name="note" rows={2} maxLength={NOTE_MAX} defaultValue={i.note} placeholder="Example: Wants a viewing after payday." className="input mt-1 w-full text-base font-normal" /></label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{QUICK_DATES.map((q) => <SubmitButton key={q.days} name="when" value={String(q.days)} className="btn btn-outline min-h-12">{q.label}</SubmitButton>)}</div>
            <div className="flex flex-wrap items-end gap-2"><label className="label block min-w-0 flex-1">Another date<input type="date" name="date" min={today} max={addDays(today, KEEP_DAYS)} defaultValue={i.next_on && i.next_on >= today ? i.next_on : ""} className="input mt-1 min-h-12 w-full text-base font-normal" /></label><SubmitButton name="when" value="date" className="btn btn-primary min-h-12">Save</SubmitButton></div>
            <SubmitButton name="when" value="done" className="min-h-11 font-semibold text-primary underline">No more follow-up needed</SubmitButton>
          </form>
        </details>
      ))}
      {ready && i.kind === "o" && <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted underline">Delete this person</summary>
        <form action={deletePerson} className="pb-2"><input type="hidden" name="person" value={i.key} /><p className="text-[15px]">The name, number and note are deleted. This can&apos;t be undone.</p><SubmitButton pendingText="Deleting…" className="btn btn-outline mt-2 min-h-12">Delete</SubmitButton></form></details>}
    </li>
  );
}

function Group({ id, title, empty, items, today, ready, openForm = false }: { id: string; title: string; empty?: string; items: FollowItem[]; today: string; ready: boolean; openForm?: boolean }) {
  if (!items.length && !empty) return null;
  return (
    <section aria-labelledby={id} data-group={id}><h2 id={id} className="text-xl font-extrabold text-primary">{title}{items.length > 0 && ` (${items.length})`}</h2>
      {items.length ? <ul className="mt-3 space-y-3">{items.map((i) => <Card key={i.key} i={i} today={today} ready={ready} openForm={openForm} />)}</ul> : <p className="card mt-3 p-4 text-muted">{empty}</p>}</section>
  );
}

/** For approved partners: who to contact today, with a date and a private note per person (0086). */
export default async function FollowUps({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; on?: string }> }) {
  const [{ user }, sp] = await Promise.all([requireUser(FOLLOW_PATH), searchParams]);
  const db = createAdminClient();
  if (!db || !(await isPropertyPartner(db, user.id))) return <EmptyState title="Your follow-up list opens after approval." text="Sign up as a real estate partner first. Once you are approved, everyone who comes through your links shows here, with a reminder for each." cta={{ href: "/real-estate-for-msmes/referral-partner", label: "Sign up as a partner" }} />;
  const [list, viewings] = await Promise.all([listFollowups(db, user.id), hostedSoon(db, user.id)]), today = manilaToday();
  if (!list) return <EmptyState title="We could not load your list." text="Nothing is lost. Please try again in a few minutes." />;
  const g = groupFollowups(list.items, today), { ready } = list;
  const said = sp.ok === "date" ? `Saved.${isDate(sp.on) ? ` We remind you on ${dayText(sp.on)}.` : ""}` : sp.ok ? OK[sp.ok] : null;
  return (
    <div className="max-w-3xl space-y-6">
      <div><h1 className="text-3xl font-extrabold text-primary">My follow-ups</h1>
        <p className="mt-2 text-muted">The people who came through you, and when to contact each one. You get one reminder in the morning when someone is due.</p></div>
      {said && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">{said}</p>}
      {sp.err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{ERR[sp.err] ?? ERR.failed}</p>}
      {!ready && <p className="card p-4 font-bold" data-follow-soon>Dates, notes and reminders open soon. Your people already show below.</p>}

      {viewings.length > 0 && (
        <section aria-labelledby="viewings" className="card p-4" data-viewings><h2 id="viewings" className="text-xl font-extrabold text-primary">Property viewings ({viewings.length})</h2>
          <ul className="mt-2 divide-y divide-line">{viewings.map((v) => <li key={v.id}><Link href={`${VIEWINGS_PATH}#v-${v.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 py-2"><span><b>{whenText(v)}</b> · {v.code}, {v.name}</span><span className="text-sm font-semibold text-primary underline">{statusText(v.status, "host", null, v.day, today).text}</span></Link></li>)}</ul></section>
      )}
      <Group id="today" title="Contact today" empty={list.items.length ? "No one is due today." : "No one yet. Share a property from your partner links, or add a person you know."} items={g.today} today={today} ready={ready} />
      {ready && (
        <details className="card p-4 sm:p-5" open={Boolean(sp.err && ["name", "mobile", "agree"].includes(sp.err))} data-add-person>
          <summary className="flex min-h-12 cursor-pointer items-center text-lg font-extrabold text-primary">Add a person you know</summary>
          <form action={writeDown} className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="label block">Name<input name="person_name" required maxLength={80} autoComplete="off" className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
            <label className="label block">Mobile number (optional)<input name="person_mobile" type="tel" inputMode="tel" maxLength={20} pattern="(\+?63|0)[ .\-]?9([ .\-]?[0-9]){9}" title="A Philippine mobile number, like 0917 123 4567" autoComplete="off" placeholder="0917 123 4567" className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
            <label className="label block">What do they need? (optional)<input name="need" maxLength={200} placeholder="Example: Small shop in Angeles City" className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
            <label className="label block">Contact them on<input type="date" name="date" min={today} max={addDays(today, KEEP_DAYS)} defaultValue={today} className="input mt-1 min-h-12 w-full text-base font-normal" /></label>
            <label className="flex min-h-11 items-start gap-2 sm:col-span-2"><input type="checkbox" name="agreed" value="yes" required className="mt-1 h-5 w-5 shrink-0" /><span>I asked this person, and they agreed that I keep their name and number here to help them with a property.</span></label>
            <SubmitButton className="btn btn-primary min-h-12 w-full sm:w-auto sm:justify-self-start">Add to my list</SubmitButton>
          </form>
        </details>
      )}
      <Group id="next" title="Coming up" items={g.next} today={today} ready={ready} />
      <Group id="undated" title="No date yet" items={g.undated} today={today} ready={ready} />
      {g.done.length > 0 && <details data-done><summary className="flex min-h-12 cursor-pointer items-center text-xl font-extrabold text-primary">Finished ({g.done.length})</summary><ul className="mt-3 space-y-3">{g.done.map((i) => <Card key={i.key} i={i} today={today} ready={ready} openForm={false} />)}</ul></details>}

      <section aria-labelledby="private" className="rounded-2xl bg-bg-soft p-4 text-[15px]"><h2 id="private" className="font-extrabold">Keep it private</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5"><li>Your notes and the people you add are locked, and only you see them on this website.</li><li>A person you add is deleted {KEEP_DAYS} days after your last change.</li><li>If someone asks you to stop, press &quot;No more follow-up needed&quot; and do not contact them again.</li></ul></section>
      <div className="flex flex-col gap-2 sm:flex-row"><Link href="/account/referrals" className="btn btn-outline min-h-12">My partner links</Link><Link href="/account/buyers" className="btn btn-outline min-h-12">My buyers</Link></div>
    </div>
  );
}
