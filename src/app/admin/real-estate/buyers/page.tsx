import Link from "next/link";
import { BuyerRow } from "@/components/real-estate/BuyerRow";
import { adminContext } from "@/lib/admin/guard";
import { listBuyers } from "@/lib/buyers-server";
import { shortName } from "@/lib/property-referral";

/** Every buyer details form (0085). First names only here: each opening of the full answers is in the audit log. */
export default async function AdminBuyers() {
  const { db } = await adminContext(["super_admin", "admin"]);
  const list = await listBuyers(db, null), ids = [...new Set((list ?? []).flatMap((b) => b.partner_id ?? []))];
  const { data } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = new Map(((data ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, shortName(p.full_name)]));
  return (
    <div className="max-w-3xl space-y-4">
      <div><Link href="/admin/real-estate" className="text-sm font-bold text-mph underline">← Real Estate overview</Link><h1 className="mt-2 text-3xl font-extrabold text-primary">Buyer details</h1>
        <p className="mt-1 text-muted">What buyers sent about how they plan to pay. Only you, other admins and the partner named by the buyer can open them. They are deleted after 180 days.</p></div>
      {list === null ? <p className="card p-5 font-bold">This opens after the next database update (0085).</p> : list.length === 0 ? <p className="card p-5 text-muted">No buyer details yet.</p>
        : <ul className="space-y-3">{list.map((b) => <BuyerRow key={b.id} b={b} partner={b.partner_id ? `Sent to ${names.get(b.partner_id) ?? "a partner"}` : "No partner"} />)}</ul>}
    </div>
  );
}
