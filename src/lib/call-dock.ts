"use client";
// Phase 7 Step 11: a voice call keeps going while the member moves between pages (owner's plan, 24 Dec 2026).
// The call box used to live inside the chat page, so leaving the page ended the call. Now the chat page only says
// "this chat can be called" (a slot); the one call box per chat lives in the site frame (CallDock), which stays while
// pages change. A chat's call box stays as long as its page is open OR its call is still going.
import { useSyncExternalStore } from "react";

export type CallSlot = {
  conversationId: string; me: string; otherName: string; permission: string; relayOn: boolean; helpOn: boolean;
  /** Step 15: the Video calls switch is on for this member (paid members only). The database checks again. */
  videoOn?: boolean;
};

type State = { slots: Record<string, CallSlot>; open: Record<string, number>; active: string | null };
let state: State = { slots: {}, open: {}, active: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** The chat page is showing (or was, while its call goes on): keep its call box. Returns "the page has gone". */
export function openSlot(slot: CallSlot): () => void {
  const id = slot.conversationId;
  state = { ...state, slots: { ...state.slots, [id]: slot }, open: { ...state.open, [id]: (state.open[id] ?? 0) + 1 } };
  emit();
  return () => {
    const n = (state.open[id] ?? 1) - 1;
    const open = { ...state.open };
    if (n > 0) open[id] = n; else delete open[id];
    const slots = { ...state.slots };
    if (n <= 0 && state.active !== id) delete slots[id];
    state = { ...state, open, slots };
    emit();
  };
}

/** A call box says its call started (id) or ended (null). Ending also drops the box if its page has gone. */
export function setActiveCall(conversationId: string, on: boolean) {
  if (on) {
    if (state.active === conversationId) return;
    state = { ...state, active: conversationId };
  } else {
    if (state.active !== conversationId) return;
    const slots = { ...state.slots };
    if (!state.open[conversationId]) delete slots[conversationId];
    state = { ...state, active: null, slots };
  }
  emit();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => state;
const empty: State = { slots: {}, open: {}, active: null };

export function useCallDock(): State {
  return useSyncExternalStore(subscribe, snapshot, () => empty);
}

/** The chat whose call is going on right now (or null). Links to the other address open a new tab while it is set. */
export function useActiveCall(): string | null {
  return useCallDock().active;
}

/** For tests: start empty. */
export function resetCallDock() { state = empty; emit(); }

/** For tests: the store as it is now. */
export const callDockState = (): State => state;
