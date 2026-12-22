import Link from "next/link";
import { acceptFriend, removeFriend, sendFriendRequest } from "@/app/account/people-actions";
import { startConversation } from "@/app/account/message-actions";
import { MutualFaces, PersonPhoto } from "./PersonPhoto";
import { connectionLabel, mutualLabel, type FriendState } from "@/lib/people-ui";
import type { Mutual } from "@/lib/business-card";
import { cardHref } from "@/lib/card-links";

export type TilePerson = {
  id: string; name: string; photo: string | null; sub?: string | null; mutual?: Mutual | null;
  friend?: FriendState; following?: boolean; followsYou?: boolean; tag?: string | null; verified?: boolean;
};

const btn = "btn min-h-11 w-full px-3 text-sm font-semibold";

function Hidden({ id, back, extra }: { id: string; back: string; extra?: Record<string, string> }) {
  return (
    <>
      <input type="hidden" name="member_id" value={id} />
      <input type="hidden" name="back" value={back} />
      {Object.entries(extra ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );
}

/** Add friend / Confirm / Cancel request, or Message once you are Friends. Plain forms: they work before JavaScript. */
export function FriendButton({ p, back }: { p: TilePerson; back: string }) {
  if (p.friend === "received") return (
    <form action={acceptFriend}><Hidden id={p.id} back={back} /><button className={`${btn} btn-primary`} aria-label={`Confirm Friend request from ${p.name}`}>Confirm</button></form>
  );
  if (p.friend === "sent") return (
    <form action={removeFriend}><Hidden id={p.id} back={back} extra={{ what: "cancelled" }} /><button className={`${btn} btn-outline`} aria-label={`Cancel your Friend request to ${p.name}`}>Cancel request</button></form>
  );
  if (p.friend === "friends") return (
    <form action={startConversation}><Hidden id={p.id} back={back} /><button className={`${btn} btn-primary`} aria-label={`Message ${p.name}`}>Message</button></form>
  );
  return (
    <form action={sendFriendRequest}><Hidden id={p.id} back={back} /><button className={`${btn} btn-primary`} aria-label={`Add ${p.name} as a Friend`}>Add friend</button></form>
  );
}

/** Delete a Friend request (they aren't told). */
export function DeleteRequest({ p, back }: { p: TilePerson; back: string }) {
  return (
    <form action={removeFriend}><Hidden id={p.id} back={back} extra={{ what: "declined" }} />
      <button className={`${btn} btn-ghost bg-[var(--line,#e5e7eb)]`} aria-label={`Delete Friend request from ${p.name}`}>Delete</button></form>
  );
}

/**
 * A person on the Friends pages, laid out like Facebook Friends: on a phone a row with a round photo on the left and two
 * buttons side by side; from tablet width a card with a big square photo on top and the buttons stacked. Pressing the
 * photo or name opens the member's business card.
 */
export function PersonTile({ p, children }: { p: TilePerson; children?: React.ReactNode }) {
  const href = cardHref(p.id);
  const conn = connectionLabel(p);
  const mutual = p.mutual && p.mutual.count > 0 ? p.mutual : null;
  return (
    <div className="card flex h-full min-w-0 gap-3 p-3 sm:flex-col sm:gap-0 sm:overflow-hidden sm:p-0">
      <Link href={href} className="shrink-0 rounded-full sm:rounded-none" aria-label={`Open ${p.name}'s business card`} tabIndex={-1}>
        <span className="sm:hidden"><PersonPhoto name={p.name} src={p.photo} size={84} /></span>
        <span className="hidden sm:block"><PersonPhoto name={p.name} src={p.photo} square size={200} /></span>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:p-3">
        <Link href={href} className="flex min-w-0 items-start gap-1 font-semibold leading-snug hover:underline">
          <span className="line-clamp-2">{p.name}</span>
          {p.verified && <span className="shrink-0 rounded-full bg-ok-soft px-1.5 text-xs font-bold text-ok" title="Verified business">✓<span className="sr-only"> Verified</span></span>}
        </Link>
        {p.tag && <span className="w-fit rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">{p.tag}</span>}
        {p.sub && <span className="line-clamp-1 text-xs text-muted">{p.sub}</span>}
        {mutual && <span className="flex items-center gap-1.5 text-xs text-muted"><MutualFaces faces={mutual.faces} />{mutualLabel(mutual.count)}</span>}
        {conn && <span className="text-xs font-semibold text-primary">{conn}</span>}
        {children && <div className="mt-auto grid grid-cols-2 gap-2 pt-2 sm:grid-cols-1">{children}</div>}
      </div>
    </div>
  );
}
