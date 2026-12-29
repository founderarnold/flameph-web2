import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { manilaToday, propertyPath } from "@/lib/properties";
import { statusText, whenText } from "@/lib/viewings";
import { allViewings } from "@/lib/viewings-server";

/** Every viewing (0087), without phone numbers or notes. */
export default async function AdminViewings() {
  const { db } = await adminContext(["super_admin", "admin"]);
  const all = await allViewings(db), today = manilaToday();
  return (
    <div className="max-w-3xl space-y-4">
      <div><Link href="/admin/real-estate" className="text-sm font-bold text-mph underline">← Real Estate overview</Link><h1 className="mt-2 text-3xl font-extrabold text-primary">Property viewings</h1>
        <p className="mt-1 text-muted">Who asked to see a property, and who shows it. Phone numbers and notes are only for those two people. <Link href="/account/viewings" className="font-semibold text-primary underline">Viewings you show yourself</Link></p></div>
      {all === null ? <p className="card p-5 font-bold">This opens after the next database update (0087).</p> : all.list.length === 0 ? <p className="card p-5 text-muted">No viewings yet.</p>
        : <ul className="space-y-3">{all.list.map((v) => <li key={v.id} className="card p-4"><div className="flex flex-wrap items-start justify-between gap-2"><p className="font-bold">{whenText(v)}</p><span className="text-sm font-semibold text-muted">{{ asked: "Waiting for the host", offered: "Waiting for the buyer", declined: "Host said no", cancelled: `Cancelled by the ${v.endedBy}` }[v.status as string] ?? statusText(v.status, "host", v.endedBy, v.day, today).text}</span></div>
          <p className="[overflow-wrap:anywhere]"><Link href={propertyPath(v.code)} className="font-semibold text-primary underline">{v.code}</Link> · {all.names.get(v.buyer) ?? "A buyer"} with {all.names.get(v.host) ?? "a host"}</p></li>)}</ul>}
    </div>
  );
}
