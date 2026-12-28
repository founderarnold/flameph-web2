"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * After a save that comes back to the same page, Next.js 15.5 can leave a page with a loading screen (loading.tsx) empty
 * until it is opened again. Seen on 28 Dec 2026 on /account/privacy: the request was saved, but the screen went blank.
 * If nothing is there shortly after the address changed, this asks for the page once more. It does nothing otherwise.
 */
export function NeverBlank({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const here = `${usePathname()}?${useSearchParams()}`;
  useEffect(() => {
    const t = [150, 1500].map((ms) => setTimeout(() => { if (box.current && box.current.childElementCount === 0) router.refresh(); }, ms));
    return () => t.forEach(clearTimeout);
  }, [here, router]);
  return <div ref={box} className="contents">{children}</div>;
}
