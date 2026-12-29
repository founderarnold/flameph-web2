import Link from "next/link";
import { PAYMENTS } from "@/lib/buyer-form";
import type { Buyer } from "@/lib/buyers-server";
import { dayText, manilaToday } from "@/lib/properties";
import { firstName, PROGRESS } from "@/lib/property-referral";

/** One buyer in a list: first name only. The rest opens on its own page, where opening is recorded. */
export function BuyerRow({ b, partner }: { b: Buyer; partner?: string }) {
  return (
    <li className="card p-4" data-buyer>
      <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-lg font-bold">{firstName(b.answers?.name)}</p>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${b.opened ? "bg-bg-soft text-muted" : "bg-ok-soft text-ok"}`}>{b.opened ? PROGRESS[b.status] ?? "In progress" : "New"}</span></div>
      <p className="text-[15px]">{PAYMENTS[b.payment]}{b.property ? ` · ${b.property}` : ""}</p>
      <p className="text-sm text-muted">{dayText(manilaToday(new Date(b.at)))} · {b.reference}{partner ? ` · ${partner}` : ""}</p>
      <Link href={`/account/buyers/${b.id}`} prefetch={false} className="btn btn-outline mt-3 min-h-12 w-full sm:w-auto">See details</Link>
    </li>
  );
}
