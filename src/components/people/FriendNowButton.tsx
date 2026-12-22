"use client";
import { useState, useTransition } from "react";
import { acceptFriend, removeFriend, sendFriendRequest, setFriend, type FriendOp } from "@/app/account/people-actions";

const FORM = { add: sendFriendRequest, accept: acceptFriend, cancel: removeFriend, decline: removeFriend } as const;
const WHAT: Partial<Record<FriendOp, string>> = { cancel: "cancelled", decline: "declined" };
/** What the button says once pressed, straight away (the save finishes in the background). */
const DONE: Record<FriendOp, string> = { add: "✓ Request sent", accept: "✓ Friends", cancel: "Request cancelled", decline: "Request deleted" };

/**
 * Add friend, Confirm, Cancel request and Delete, changed on screen the moment they are pressed (owner, 22 Dec 2026:
 * after Add friend the screen took seconds to change, so members pressed again or thought it failed). The save runs in
 * the background; if it fails the button comes back and says so. Before the page's JavaScript loads it is a plain form
 * (the same action as before), so it still works.
 */
export function FriendNowButton({ memberId, op, back, label, ariaLabel, className }: { memberId: string; op: FriendOp; back: string; label: string; ariaLabel: string; className: string }) {
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  function press(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (done) return;
    setDone(true);
    setFailed(false);
    start(async () => {
      let ok = false;
      try { ok = (await setFriend(memberId, op)).ok; } catch { ok = false; }
      if (!ok) { setDone(false); setFailed(true); }
    });
  }
  return (
    <form action={FORM[op]}>
      <input type="hidden" name="member_id" value={memberId} />
      <input type="hidden" name="back" value={back} />
      {WHAT[op] && <input type="hidden" name="what" value={WHAT[op]} />}
      <button onClick={press} aria-label={done ? DONE[op] : ariaLabel} aria-disabled={done || undefined}
        className={done ? className.replace(/\bbtn-primary\b/, "btn-outline") : className}>
        {done ? DONE[op] : label}
      </button>
      {failed && <p role="alert" className="mt-1 text-xs text-danger">Didn&apos;t save. Try again.</p>}
      <span role="status" className="sr-only">{done ? DONE[op] : ""}</span>
    </form>
  );
}
