import Link from "next/link";
import { adminContext } from "@/lib/admin/guard";
import { dayText } from "@/lib/properties";
import { getAgreement } from "@/lib/property-referral-server";
import { uploadAgreement } from "../referred/actions";

const ERR: Record<string, string> = { file: "Please choose a PDF file.", big: "That file is larger than 4 MB. Save a smaller PDF and try again.", failed: "That didn't upload. Please try again." };

export default async function AgreementAdmin({ searchParams }: { searchParams: Promise<{ done?: string; err?: string }> }) {
  const { db } = await adminContext(["super_admin", "admin"]);
  const [sp, a] = await Promise.all([searchParams, getAgreement(db)]);
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/admin/real-estate" className="inline-flex min-h-11 items-center text-sm font-bold text-mph underline">Real Estate overview</Link>
      <h1 className="text-3xl font-extrabold text-primary">Affiliate marketing agreement</h1>
      <p className="text-muted">For freelancers and part-timers who are FLAME PH affiliate marketers only. Commissions or pay are discussed in this agreement. Partners accredited with Mapiles Realty follow the agreement they signed with Mapiles instead.</p>
      {sp.done && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">Posted. Affiliate marketers can read it on their &quot;People I referred&quot; page now.</p>}
      {sp.err && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{ERR[sp.err] ?? ERR.failed}</p>}
      <div className="card p-4" data-agreement={a ? "posted" : "none"}>{a
        ? <p>Posted on <b>{dayText(a.on)}</b>: <Link href="/account/referrals/agreement" prefetch={false} target="_blank" className="inline-flex min-h-11 items-center font-bold text-primary underline [overflow-wrap:anywhere]">{a.name}</Link></p>
        : <p><b>None posted yet.</b> Affiliate marketers see &quot;The agreement is not posted yet&quot;.</p>}</div>
      <form action={uploadAgreement} className="card space-y-3 p-4">
        <label className="label block">{a ? "Replace it with a new PDF" : "PDF file"}<input type="file" name="file" accept="application/pdf" required className="input mt-1 w-full text-base" /><span className="mt-1 block text-sm font-normal text-muted">Up to 4 MB.</span></label>
        <button className="btn btn-primary min-h-12 w-full sm:w-auto">Post the agreement</button>
      </form>
    </div>
  );
}
