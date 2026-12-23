import Link from "next/link";
import { CARD_KIND, CARD_STATUS, money, safeCardUrl, type RecordCard } from "@/lib/team-inbox";

const SOURCE: Record<string, string> = { flameph: "FLAME PH", marketplaceph: "MarketplacePH", managerspizza: "Manager's Pizza", negosyodepot: "NegosyoDepot" };
const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Quote, order and payment cards in a business chat (0071). The database makes them from the real records only;
 * nobody can type or change one in the chat. Each shows the exact amount, currency, reference and status, and opens
 * the real record. Shown the same way to the customer and to the staff.
 */
export function RecordCards({ cards }: { cards: RecordCard[] }) {
  if (cards.length === 0) return null;
  return (
    <section aria-label="Quotes, orders and payments" className="space-y-2">
      {cards.map((k) => {
        const url = safeCardUrl(k.url);
        return (
          <article key={k.id} className="card flex flex-wrap items-center gap-x-3 gap-y-1 border-l-4 border-l-primary p-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{CARD_KIND[k.kind]} · {SOURCE[k.source] ?? k.source} · {k.reference}</p>
              {k.title && <p className="truncate font-semibold">{k.title}</p>}
              <p className="text-lg font-bold tabular-nums">{money(k.amount, k.currency) || "No amount yet"}</p>
              <p className="text-sm"><span className="font-semibold">{CARD_STATUS[k.status] ?? k.status}</span> <span className="text-muted">· updated {when(k.updated_at)}</span></p>
            </div>
            {url && <Link href={url} className="btn btn-outline inline-flex min-h-12 items-center px-4 text-sm font-semibold">Open {CARD_KIND[k.kind].toLowerCase()}</Link>}
          </article>
        );
      })}
      <p className="text-xs text-muted">These cards come from the real {cards.some((k) => k.kind === "quote") ? "quote" : "record"} and update with it. Nobody can change them in the chat.</p>
    </section>
  );
}
