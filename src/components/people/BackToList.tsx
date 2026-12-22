"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { previousPage } from "@/components/NavTrail";

type Target = { label: string; back: boolean };

const LISTS: [RegExp, string][] = [[/^\/friends(\?|$)/, "Back to Friends"], [/^\/members(\/|\?|$)/, "Back to Find members"], [/^\/home(\?|$)/, "Back to Home"], [/^\/messages(\/|\?|$)/, "Back to Messages"]];

/**
 * "← Back to Friends" at the top of a business card (owner, 22 Dec 2026: the phone's Back button was the only way back
 * to the list of members). When the member came from a list in this tab it goes back (instant, same place in the list);
 * when the card was opened from a shared link or a fresh page it opens Friends instead of leaving the site.
 */
export function BackToList({ fallback = "/friends", fallbackLabel = "See all Friends", className = "" }: { fallback?: string; fallbackLabel?: string; className?: string }) {
  const router = useRouter();
  const [to, setTo] = useState<Target | null>(null);
  useEffect(() => {
    // After NavTrail has recorded this page (its effect runs after this one).
    const t = window.setTimeout(() => {
      const prev = previousPage();
      if (!prev || window.history.length < 2) return;
      const known = LISTS.find(([re]) => re.test(prev));
      setTo({ label: known ? known[1] : "Back", back: true });
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const cls = `inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-primary hover:underline ${className}`;
  const arrow = <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>;
  return (
    <nav aria-label="Back" className="flex flex-wrap items-center justify-between gap-x-4">
      {to?.back ? (
        <a href={fallback} className={cls} onClick={(e) => { e.preventDefault(); router.back(); }}>{arrow}{to.label}</a>
      ) : (
        <Link href={fallback} className={cls}>{arrow}{fallbackLabel}</Link>
      )}
      {to?.back && to.label !== "Back to Friends" && <Link href={fallback} className="min-h-11 content-center text-sm font-semibold text-muted hover:underline">{fallbackLabel}</Link>}
    </nav>
  );
}
