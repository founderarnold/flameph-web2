"use client";
import { createContext, useContext, useEffect, useState } from "react";

// "Remove" on People you may know: hides that person on this device, like Facebook's Remove. Nothing is sent to them.
const KEY = "flameph_hidden_suggestions";
const Ctx = createContext<(() => void) | null>(null);

function hiddenIds(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(-300) : []; } catch { return []; }
}

export function DismissableItem({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const [gone, setGone] = useState(false);
  useEffect(() => { if (hiddenIds().includes(id)) setGone(true); }, [id]);
  const hide = () => {
    setGone(true);
    try { localStorage.setItem(KEY, JSON.stringify([...hiddenIds().filter((x) => x !== id), id])); } catch { /* private mode: hide for now only */ }
  };
  if (gone) return null;
  return <li className={className}><Ctx.Provider value={hide}>{children}</Ctx.Provider></li>;
}

export function RemoveSuggestion({ name }: { name: string }) {
  const hide = useContext(Ctx);
  return (
    <button type="button" onClick={() => hide?.()} className="btn btn-ghost min-h-11 w-full bg-[var(--line,#e5e7eb)] px-3 text-sm font-semibold"
      aria-label={`Remove ${name} from People you may know`}>
      Remove
    </button>
  );
}
