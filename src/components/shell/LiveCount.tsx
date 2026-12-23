"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CountBadge } from "@/components/ui";
import { COUNTS_EVENT, lastCounts, type ShellCounts } from "@/lib/live-counts";

/**
 * A count that follows the newest numbers read in this tab (src/lib/live-counts.ts). `initial` is the number the page
 * was drawn with; a newer page from the server (router refresh) brings a new one.
 */
export function useLiveCount(kind: keyof ShellCounts, initial: number): number {
  const [n, setN] = useState(initial);
  useEffect(() => { setN(initial); }, [initial]);
  useEffect(() => {
    const last = lastCounts();
    if (last) setN(last[kind]);
    const on = (e: Event) => setN((e as CustomEvent<ShellCounts>).detail[kind]);
    window.addEventListener(COUNTS_EVENT, on);
    return () => window.removeEventListener(COUNTS_EVENT, on);
  }, [kind]);
  return n;
}

/** The header's Messages and Business inbox buttons, with a count that stays current without reloading the page. */
export function HeaderCountLink({ kind, initial, href, name, "data-shell": shell, badgeLabel, className, children }: {
  kind: keyof ShellCounts; initial: number; href: string; name: string; "data-shell": string; badgeLabel: string; className: string; children: React.ReactNode;
}) {
  const n = useLiveCount(kind, initial);
  const words = kind === "unread" ? `${n} unread` : `${n} new`;
  return (
    <Link prefetch={false} href={href} data-shell={shell} data-count={n} aria-label={n ? `${name}, ${words}` : name} className={className}>
      {children}
      {n > 0 && <span aria-hidden className="absolute -right-0.5 -top-0.5"><CountBadge count={n} label={badgeLabel} /></span>}
    </Link>
  );
}
