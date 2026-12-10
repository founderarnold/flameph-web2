import Link from "next/link";
import { Notice } from "@/components/ui";
import { ScrollIntoView } from "@/components/ScrollIntoView";
import { cancelSeat, takeSeat } from "@/app/workshops/actions";
import { signUpToRegister, workshopError } from "@/lib/workshops";
import type { SeatView } from "@/lib/event-seats-server";

/** The message a seat action left on the page (?ev=…&seat=… or &err=…), for the event it was about. */
export type SeatResult = { register?: string; ev?: string; seat?: string; err?: string; pos?: string };

/**
 * Register block on an event card (0045). Visitors: sign up first, then come back here with registration ready to finish.
 * Members: one press for a seat, or a waitlist place when it is full; cancel gives the seat to the next in line.
 */
export function EventSeat({ event, path, view, result }: {
  event: { id: string; title: string; capacity: number | null; registration_open: boolean };
  path: string; view: SeatView; result?: SeatResult;
}) {
  const counts = view.counts[event.id];
  const mine = view.mine[event.id];
  const full = event.capacity != null && counts != null && counts.confirmed >= event.capacity;
  const here = result?.ev === event.id;
  const resumed = result?.register === event.id && !mine;
  const links = signUpToRegister(path, event.id);
  return (
    <div className="mt-4 space-y-3" id={`seat-${event.id}`}>
      {(here || resumed) && <ScrollIntoView id={`seat-${event.id}`} />}
      {event.capacity != null && counts && (
        <p className="text-sm font-semibold text-muted">
          {full ? "Full" : `${Math.max(event.capacity - counts.confirmed, 0)} of ${event.capacity} seats left`}
          {counts.waitlisted > 0 && ` · ${counts.waitlisted} on the waitlist`}
        </p>
      )}
      {here && result?.seat === "confirmed" && <Notice tone="ok">You&apos;re registered. Your seat is confirmed. We&apos;ll remind you before the event.</Notice>}
      {here && result?.seat === "waitlisted" && <Notice tone="info">This event is full, so you&apos;re on the waitlist{result.pos ? ` (place ${result.pos})` : ""}. If a seat opens up, it goes to the first person in line and we&apos;ll tell you right away.</Notice>}
      {here && result?.seat === "cancelled" && <Notice tone="ok">Cancelled. Your seat goes to the next person in line. Thank you for letting us know.</Notice>}
      {here && result?.err && <Notice tone="danger">{workshopError(result.err)}</Notice>}
      {!event.registration_open ? null : !view.signedIn ? (
        <div className="flex flex-wrap items-center gap-3">
          <Link href={links.join} className="btn btn-primary">{full ? "Join the waitlist" : "Register"}</Link>
          <span className="text-sm text-muted">Free FLAME PH account needed. Already a member? <Link href={links.login} className="font-semibold text-primary underline">Log in</Link></span>
        </div>
      ) : mine ? (
        <form action={cancelSeat} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="event" value={event.id} /><input type="hidden" name="path" value={path} />
          <span className="font-bold text-ok">{mine === "confirmed" ? "✓ You're registered" : "You're on the waitlist"}</span>
          <button className="btn btn-ghost min-h-11 text-sm underline">{mine === "confirmed" ? "Cancel my seat" : "Leave the waitlist"}</button>
        </form>
      ) : (
        <form action={takeSeat} className={resumed ? "rounded-xl border-2 border-flame bg-warn-soft p-4" : ""}>
          <input type="hidden" name="event" value={event.id} /><input type="hidden" name="path" value={path} />
          {resumed && <p className="mb-3 font-semibold">Welcome! Your account is ready. Press the button to finish registering for {event.title}.</p>}
          <button className="btn btn-primary" autoFocus={resumed}>{full ? "Join the waitlist" : resumed ? "Finish registering" : "Register"}</button>
        </form>
      )}
    </div>
  );
}
