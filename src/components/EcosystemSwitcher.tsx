"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PlatformList } from "./PlatformList";

/**
 * The platform switcher button in the header on tablets and computers (Phase 7, owner 1 Dec 2026). Phones have the same
 * list in the menu (Ecosystem Platforms). Opens a small panel with the four FLAME PH platforms; Escape, a click outside
 * or picking a platform closes it, and focus goes back to the button.
 */
export function EcosystemSwitcher({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const p = usePathname();
  useEffect(() => setOpen(false), [p]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={ref} className="relative hidden md:block" data-eco-switcher>
      <button ref={btn} type="button" aria-expanded={open} aria-controls="eco-switcher" aria-label="FLAME PH platforms: switch site"
        title="FLAME PH platforms" onClick={() => setOpen(!open)} className="btn btn-ghost h-11 w-11 p-0">
        <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
          {[3, 10, 17].flatMap((y) => [3, 10, 17].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" />))}
        </svg>
      </button>
      <div id="eco-switcher" hidden={!open} className="absolute right-0 top-full z-50 pt-2">
        <section aria-labelledby="eco-switcher-h" className="card max-h-[calc(100dvh-90px)] w-[22rem] overflow-y-auto p-3 shadow-lg">
          <h2 id="eco-switcher-h" className="px-1 font-display text-base font-extrabold text-primary">FLAME PH platforms</h2>
          <PlatformList signedIn={signedIn} from={p ?? undefined} onPick={() => () => setOpen(false)} />
        </section>
      </div>
    </div>
  );
}
