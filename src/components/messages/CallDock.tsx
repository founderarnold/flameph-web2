"use client";
// Phase 7 Step 11: the call box for each chat lives here, in the site frame, so a voice call is not cut off when the
// member moves to another chat or page on the same address. See src/lib/call-dock.ts.
import { useEffect } from "react";
import { openSlot, useCallDock, type CallSlot } from "@/lib/call-dock";
import { START_CALL_EVENT, type StartCallDetail } from "@/lib/calls";
import { PhoneIcon, VoiceCall } from "@/components/messages/VoiceCall";

/** In the site frame (root layout): one call box per chat that is open on screen or still in a call. */
export function CallDock() {
  const { slots } = useCallDock();
  return <>{Object.values(slots).map((s) => <VoiceCall key={s.conversationId} {...s} docked />)}</>;
}

/** The phone icon at the top of a chat. Puts this chat's call box in the frame while the page is open. */
export function CallSlotButton(slot: CallSlot) {
  const { conversationId, me, otherName, permission, relayOn, helpOn } = slot;
  useEffect(() => openSlot({ conversationId, me, otherName, permission, relayOn, helpOn }), [conversationId, me, otherName, permission, relayOn, helpOn]);
  const { active, slots } = useCallDock();
  const busy = active !== null;
  return (
    <button type="button" data-call-slot={conversationId} disabled={busy || !slots[conversationId]}
      onClick={() => window.dispatchEvent(new CustomEvent<StartCallDetail>(START_CALL_EVENT, { detail: { conversationId } }))}
      aria-label={`Voice call ${otherName}`} title={busy ? "You are on a call" : "Voice call"}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-primary hover:border-primary disabled:opacity-50">
      <PhoneIcon />
    </button>
  );
}
