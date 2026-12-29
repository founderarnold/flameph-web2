import { waitingApplicants } from "@/lib/accreditation-server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { getSession } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { WAITING_FILTER } from "@/lib/business-review-queue";
import { adminMenuFor } from "@/lib/admin/menu";

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ denied?: string; error?: string }> }) {
  const sp = await searchParams;
  // Members who hold only a partner role (0031) start at Admin > Partners.
  const { roles } = await getSession();
  if (roles.length && !roles.some((r) => ["super_admin", "admin", "editor", "chapter_leader"].includes(r))) redirect("/admin/partners");
  const { db, isAdmin } = await adminContext();
  const { data: stats } = await db.rpc("public_stats");
  const [newSubs, pending, thumbsDown, propertyInquiries, referralPartners, careerApplications, waiting] = await Promise.all([
    db.from("submissions").select("id", { count: "exact", head: true }).eq("status", "new"),
    db.from("businesses").select("id", { count: "exact", head: true }).or(WAITING_FILTER),
    db.from("ai_feedback").select("id", { count: "exact", head: true }).eq("helpful", false).eq("reviewed", false),
    db.from("property_inquiries").select("id", { count: "exact", head: true }),
    db.from("corporate_h_referral_partners").select("id", { count: "exact", head: true }),
    db.from("corporate_h_applications").select("id", { count: "exact", head: true }),
    isAdmin ? waitingApplicants(db) : 0,
  ]);
  const s = (stats ?? {}) as Record<string, number>;
  // Every admin area this person can open, from the same list as the side menu (src/lib/admin/menu.ts).
  const areas = adminMenuFor(roles).filter((g) => g.key !== "start");
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold text-primary">Admin dashboard</h1>
      {sp.denied && <Notice>You don&apos;t have permission for that.</Notice>}
      {sp.error === "service-key" && <Notice>SUPABASE_SERVICE_ROLE_KEY is not set, so admin tools can&apos;t run.</Notice>}
      {isAdmin && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Link href="/admin/submissions?status=new" className="card p-4 hover:border-primary"><p className="text-sm text-muted">New form submissions</p><p className="text-3xl font-extrabold">{newSubs.count ?? 0}</p></Link>
          <Link href="/admin/directory" className="card p-4 hover:border-primary"><p className="text-sm text-muted">Businesses waiting for review</p><p className="text-3xl font-extrabold">{pending.count ?? 0}</p></Link>
          <Link href="/admin/ai" className="card p-4 hover:border-primary"><p className="text-sm text-muted">Unreviewed 👎 AI answers</p><p className="text-3xl font-extrabold">{thumbsDown.count ?? 0}</p></Link>
        </div>
      )}
      {isAdmin && (
        <Link href="/admin/real-estate" className="card block border-l-4 border-l-mph p-5 hover:border-primary">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-bold uppercase tracking-wide text-mph">Real Estate for MSMEs</p><h2 className="mt-1 text-xl font-extrabold text-primary">Mapiles Realty Corporate H records</h2></div>
            <div className="flex gap-5 text-center">
              <div><p className="text-2xl font-extrabold">{propertyInquiries.count ?? 0}</p><p className="text-xs text-muted">Properties</p></div>
              <div><p className="text-2xl font-extrabold">{referralPartners.count ?? 0}</p><p className="text-xs text-muted">Referrals</p></div>
              <div><p className="text-2xl font-extrabold">{careerApplications.count ?? 0}</p><p className="text-xs text-muted">Careers</p></div>
            </div>
          </div>
        </Link>
      )}
      {isAdmin && (
        <Link href="/admin/real-estate/accreditation" className={`card flex flex-wrap items-center justify-between gap-3 border-l-4 p-5 hover:border-primary ${waiting ? "border-l-flame bg-flame-soft" : "border-l-ok"}`} data-accreditation-waiting={waiting}>
          <span><span className="block text-xl font-extrabold text-primary">Mapiles accreditation</span><span className="text-muted">{waiting ? "Marketing Associates, Sales Managers and partners who need your decision." : "Nobody is waiting for approval."}</span></span>
          <span className="text-center"><span className="block text-3xl font-extrabold">{waiting}</span><span className="text-sm">waiting</span></span>
        </Link>
      )}
      <section aria-labelledby="admin-areas" className="space-y-3">
        <div>
          <h2 id="admin-areas" className="text-lg font-bold">All admin areas</h2>
          <p className="text-sm text-muted">Tip: type in the search box at the top of the admin menu to jump to any page. On a computer, press <kbd className="rounded border border-line px-1">/</kbd> to start typing.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {areas.map((g) => (
            <div key={g.key} className="card p-4" data-admin-area={g.key}>
              <h3 className="font-bold">{g.label}</h3>
              <p className="text-xs text-muted">{g.hint}</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {g.items.filter((i) => !i.searchOnly).slice(0, 8).map((i) => <li key={i.href}><Link href={i.href} className="chip !text-xs">{i.label}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <div className="card p-5">
        <h2 className="text-lg font-bold">Live statistics</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["members", "Members"], ["members_this_month", "New this month"], ["provinces", "Provinces"], ["businesses", "Listed businesses"], ["verified_businesses", "Verified"], ["active_chapters", "Active chapters"], ["events_held", "Events held"], ["ai_answers", "AI answers"]].map(([k, l]) => (
            <div key={k}><dt className="text-sm text-muted">{l}</dt><dd className="text-2xl font-extrabold">{s[k] ?? "—"}</dd></div>
          ))}
        </dl>
      </div>
    </div>
  );
}
