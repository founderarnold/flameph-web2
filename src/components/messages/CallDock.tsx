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

/** The video camera icon (Step 15: paid video calls). */
export function VideoIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2.5" y="6" width="13" height="12" rx="2.5" /><path d="M15.5 10.5l6-3.5v10l-6-3.5z" />
    </svg>
  );
}

/** The phone icon at the top of a chat (and the camera icon for paid members when Video calls is on). Puts this
 *  chat's call box in the frame while the page is open. */
export function CallSlotButton(slot: CallSlot) {
  const { conversationId, me, otherName, permission, relayOn, helpOn, videoOn = false } = slot;
  useEffect(() => openSlot({ conversationId, me, otherName, permission, relayOn, helpOn, videoOn }), [conversationId, me, otherName, permission, relayOn, helpOn, videoOn]);
  const { active, slots } = useCallDock();
  const busy = active !== null;
  const start = (kind: "voice" | "video") =>
    window.dispatchEvent(new CustomEvent<StartCallDetail>(START_CALL_EVENT, { detail: { conversationId, kind } }));
  const cls = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-primary hover:border-primary disabled:opacity-50";
  return (
    <>
      {videoOn && (
        <button type="button" data-video-slot={conversationId} disabled={busy || !slots[conversationId]} onClick={() => start("video")}
          aria-label={`Video call ${otherName}`} title={busy ? "You are on a call" : "Video call (camera starts off)"} className={cls}>
          <VideoIcon />
        </button>
      )}
      <button type="button" data-call-slot={conversationId} disabled={busy || !slots[conversationId]} onClick={() => start("voice")}
        aria-label={`Voice call ${otherName}`} title={busy ? "You are on a call" : "Voice call"} className={cls}>
        <PhoneIcon />
      </button>
    </>
  );
}
