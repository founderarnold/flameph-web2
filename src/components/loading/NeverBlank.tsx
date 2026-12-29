"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** When to look again after a button or form, in milliseconds. Further apart each time, so a slow phone is not disturbed. */
const LOOK_AGAIN = [300, 700, 1300, 2200, 3500, 5500, 8500, 13000, 20000, 30000, 45000, 60000];

/**
 * Member pages with a loading screen (loading.tsx) and a save that comes back to them, in Next.js 15.5:
 *
 * 1. The page could stay on "Saving…" for good although the save went through. React waits for the new page behind the
 *    loading screen and can miss that it is ready; any later update on the screen makes it look again. So after a
 *    button or a form, this makes a few tiny updates. Measured 29 Dec 2026, 30 saves each: 11 to 21 stuck before, 0 after,
 *    and 0 without a loading screen. Next.js 15.5.31 still had it.
 * 2. The page could be left empty (seen 28 Dec 2026 on /account/privacy). If nothing is there shortly after the address
 *    changed, this asks for the page once more.
 */
export function NeverBlank({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const here = `${usePathname()}?${useSearchParams()}`;
  const [, lookAgain] = useState(0);
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const stop = () => timers.forEach(clearTimeout);
    const start = () => { stop(); timers = LOOK_AGAIN.map((ms) => setTimeout(() => lookAgain((n) => n + 1), ms)); };
    const pressed = (e: Event) => { if (e.type === "submit" || (e.target instanceof Element && e.target.closest("button"))) start(); };
    document.addEventListener("submit", pressed, true);
    document.addEventListener("click", pressed, true);
    return () => { stop(); document.removeEventListener("submit", pressed, true); document.removeEventListener("click", pressed, true); };
  }, []);
  useEffect(() => {
    const t = [150, 1500].map((ms) => setTimeout(() => { if (box.current && box.current.childElementCount === 0) router.refresh(); }, ms));
    return () => t.forEach(clearTimeout);
  }, [here, router]);
  return <div ref={box} className="contents">{children}</div>;
}
