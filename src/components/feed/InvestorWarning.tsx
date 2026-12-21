import Link from "next/link";
import { INVESTOR_REMINDER_PATH, INVESTOR_SHORT_EN, INVESTOR_SHORT_TL, INVESTOR_WARNING_EN, INVESTOR_WARNING_TL } from "@/lib/legal-text";

/**
 * Investor/funder warning (Community Guidelines section 5). Always shown on such a post and its replies; it has no close button.
 * The short form is always visible. The full warning (English and Filipino) opens from "Read the full reminder" in one tap,
 * with no JavaScript, and also has its own page. open: start with the full warning showing (composer, profile type picker).
 */
export function InvestorWarning({ compact = false, open = false }: { compact?: boolean; open?: boolean }) {
  return (
    <div role="note" aria-label="Investor and funder warning" data-fixed-warning="investor"
      className={`rounded-xl border-l-4 border-warn bg-warn-soft p-3 text-fg ${compact ? "text-xs" : "text-sm"}`}>
      <p><span aria-hidden>⚠️ </span><strong>{INVESTOR_SHORT_EN}</strong></p>
      <p lang="fil" className="mt-1">{INVESTOR_SHORT_TL}</p>
      <details open={open} className="group mt-1.5">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-primary underline [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Read the full reminder · Basahin ang buong paalala</span>
          <span className="hidden group-open:inline">Hide the full reminder · Itago</span>
        </summary>
        <div className="mt-1 space-y-2">
          <p>{INVESTOR_WARNING_EN}</p>
          <p lang="fil">{INVESTOR_WARNING_TL}</p>
          <p><Link href={INVESTOR_REMINDER_PATH} className="underline">Open this reminder on its own page</Link></p>
        </div>
      </details>
    </div>
  );
}
