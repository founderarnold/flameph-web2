import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { manilaToday, readPartner } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";
import { RE_PARTNER } from "@/lib/real-estate-partner";
import { savePartner } from "../actions";
import { Notice } from "../Notice";

const label = "label block";
const input = "input mt-1 min-h-11 w-full text-base";
const hint = "mt-1 block text-sm font-normal text-muted";

export default async function PartnerDetails({ searchParams }: { searchParams: Promise<{ done?: string; err?: string }> }) {
  const { db } = await adminContext(["super_admin", "admin"]);
  const [sp, { data }, { data: found }] = await Promise.all([
    searchParams,
    db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle(),
    db.from("businesses").select("id, name").eq("published", true).ilike("name", "%mapiles%").order("name").limit(50),
  ]);
  const p = readPartner(data?.value);
  const list = [...(found ?? [])] as { id: string; name: string }[];
  if (p.business_id && !list.some((b) => b.id === p.business_id)) list.unshift({ id: p.business_id, name: p.business_name || "Current page" });
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/admin/real-estate/listings" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">All properties</Link>
      <h1 className="text-3xl font-extrabold text-primary">Broker details</h1>
      <p className="text-muted">Shown on every property. Copy them from the papers {RE_PARTNER} gives you, and check the license on the PRC website before saving.</p>
      <Notice {...sp} />
      <form action={savePartner} className="card space-y-4 p-4 sm:p-5" data-partner-form>
        <label className={label}>Licensed broker&apos;s full name<input name="broker_name" required maxLength={120} defaultValue={p.broker_name} className={input} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>PRC license number<input name="prc_no" required maxLength={60} defaultValue={p.prc_no} className={input} /></label>
          <label className={label}>DHSUD registration number<input name="dhsud_no" maxLength={60} defaultValue={p.dhsud_no} className={input} /><span className={hint}>If they have one.</span></label>
          <label className={label}>Valid until<input name="valid_until" type="date" required defaultValue={p.valid_until} className={input} /><span className={hint}>After this date, all properties are taken off the website until you renew it here.</span></label>
          <label className={label}>Date Mapiles confirmed<input name="confirmed_on" type="date" required max={manilaToday()} defaultValue={p.confirmed_on} className={input} /></label>
        </div>
        <label className={label}>Who at Mapiles confirmed these in writing<input name="confirmed_by" required maxLength={120} defaultValue={p.confirmed_by} className={input} /><span className={hint}>For our records only. Visitors never see this.</span></label>
        <label className={label}>Business page that answers the chats
          <select name="business_id" defaultValue={p.business_id ?? ""} className={input}>
            <option value="">None yet (questions go to the property form)</option>
            {list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <span className={hint}>{list.length ? "Questions arrive in that page's Team inbox." : "No published business with Mapiles in its name was found in the directory. Add their business page first, then choose it here."}</span></label>
        <button className="btn btn-primary min-h-12 w-full sm:w-auto">Save broker details</button>
      </form>
    </div>
  );
}
