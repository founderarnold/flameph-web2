import Link from "next/link";
import { notFound } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { PROPERTY_COLS, PROPERTY_STATUS, propertyPath, type Property } from "@/lib/properties";
import { setPropertyStatus } from "../actions";
import { Notice } from "../Notice";
import { PropertyForm } from "../PropertyForm";

const Button = ({ id, to, children, main }: { id: string; to: string; children: React.ReactNode; main?: boolean }) => (
  <form action={setPropertyStatus}><input type="hidden" name="property_id" value={id} /><button name="to" value={to} className={`btn min-h-12 w-full ${main ? "btn-primary" : "btn-outline"}`}>{children}</button></form>
);

export default async function EditProperty({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; err?: string }> }) {
  const [{ id }, sp, { db }] = await Promise.all([params, searchParams, adminContext(["super_admin", "admin"])]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await db.from("property_listings").select(`${PROPERTY_COLS}, admin_note`).eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as unknown as Property & { admin_note: string | null };
  const onSite = p.status === "live" || p.status === "closed";
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/real-estate/listings" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">All properties</Link>
      <h1 className="text-3xl font-extrabold text-primary [overflow-wrap:anywhere]">{p.title}</h1>
      <Notice {...sp} />
      <section className="card p-4" data-property-status={p.status}>
        <p>{p.code} · <b>{PROPERTY_STATUS[p.status]}</b>{onSite && <> · <Link href={propertyPath(p.code)} target="_blank" className="inline-flex min-h-11 items-center font-bold text-primary underline">See it on the website</Link></>}</p>
        <div className="mt-2 grid gap-2 sm:flex sm:flex-wrap">
          {p.status !== "live" && <Button id={p.id} to="publish" main>Put on the website</Button>}
          {p.status === "live" && <Button id={p.id} to="close">No longer available</Button>}
          {onSite && <Button id={p.id} to="hide">Hide from the website</Button>}
        </div>
        <p className="mt-2 text-sm text-muted">Save your changes below first. These buttons only change where the property shows.</p>
      </section>
      <PropertyForm key={data.photos.join()} p={p} />
    </div>
  );
}
