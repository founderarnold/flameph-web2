"use client";
import { useSyncExternalStore } from "react";
import { readSavedCodes, toggleCode } from "@/lib/property-saved";

// Saved properties stay on this device only: no account needed, and nobody at FLAME PH can see them.
const KEY = "flameph-saved-properties";
let current: string[] | null = null;
const listeners = new Set<() => void>();
const load = () => { try { current = readSavedCodes(localStorage.getItem(KEY)); } catch { current ??= []; } return current!; };
const other = (e: StorageEvent) => { if (e.key === KEY) { load(); listeners.forEach((f) => f()); } };

export function toggleSaved(code: string) {
  current = toggleCode(load(), code);
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private window: kept until the page closes */ }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  if (!listeners.size) window.addEventListener("storage", other);
  listeners.add(f);
  return () => { listeners.delete(f); if (!listeners.size) window.removeEventListener("storage", other); };
};
/** Null while the page is still loading, so nothing flashes "empty" first. */
export const useSaved = () => useSyncExternalStore<string[] | null>(subscribe, () => current ?? load(), () => null);
