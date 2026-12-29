import Link from "next/link";
import { BuyerRow } from "@/components/real-estate/BuyerRow";
import { ShareAction } from "@/components/share/ShareAction";
import { EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { BUYER_FORM_PATH } from "@/lib/buyer-form";
import { buyersReady, listBuyers } from "@/lib/buyers-server";
import { isPropertyPartner } from "@/lib/properties-server";
import { partnerTag, withReferrer } from "@/lib/property-referral";
import { partnerRoleOf } from "@/lib/property-referral-server";
import { SHARE_ORIGIN } from "@/lib/real-estate-share-meta";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata = { title: "My buyers", robots: { index: false } };

/** For approved partners: the buyer form link, and what each buyer sent. */
export default async function MyBuyers({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const [{ supabase, user }, sp] = await Promise.all([requireUser("/account/buyers"), searchParams]);
  const db = createAdminClient();
  const allowed = db ? await isPropertyPartner(db, user.id) : false;
  if (!db || !allowed) return <EmptyState title="Buyer details open after approval." text="Sign up as a real estate partner first. Once you are approved, you can send buyers a short form and see which way of paying may fit them." cta={{ href: "/real-estate-for-msmes/referral-partner", label: "Sign up as a partner" }} />;
  const [ready, role, { data: me }, list] = await Promise.all([buyersReady(db), partnerRoleOf(db, user.id), supabase.from("profiles").select("member_code").eq("id", user.id).maybeSingle(), listBuyers(db, user.id)]);
  const tag = partnerTag(role, me?.member_code as string | undefined), path = withReferrer(BUYER_FORM_PATH, tag);
  return (
    <div className="max-w-3xl space-y-6">
      <div><h1 className="text-3xl font-extrabold text-primary">My buyers</h1>
        <p className="mt-2 text-muted">Send a buyer the short form. You then see if Pag-IBIG, a bank, in-house or cash may fit them, and what they should prepare.</p>
        <Link href="/account/follow-ups" className="btn btn-outline mt-3 min-h-12 w-full sm:w-auto">Who to contact today</Link></div>
      {sp.deleted && <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">Deleted.</p>}
      {!ready ? <p className="card p-5 font-bold" data-buyer-soon>The buyer form opens soon.</p> : (
        <section className="card p-4 sm:p-5" aria-labelledby="send"><h2 id="send" className="text-xl font-extrabold text-primary">Send the form</h2>
          {tag ? (
            <>
              <p className="mt-2 select-all rounded-lg bg-bg-soft px-3 py-2 font-mono text-sm [overflow-wrap:anywhere]" data-buyer-link>{SHARE_ORIGIN.replace(/^https:\/\//, "")}{path}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <ShareAction url={`${SHARE_ORIGIN}${path}`} title="Buyer details" heading="Send the buyer form" className="btn btn-primary min-h-12 w-full"
                  captions={[{ lang: "tl", text: "Para matulungan kitang malaman kung Pag-IBIG, bank, in-house o cash ang bagay sa iyo, paki-fill up ito. Mga 5 minutes lang." }, { lang: "en", text: "Please fill this in so I can help you see if Pag-IBIG, a bank, in-house or cash fits you. It takes about 5 minutes." }]} />
                <Link href={BUYER_FORM_PATH} className="btn btn-outline min-h-12">Fill it in with a buyer</Link>
              </div>
            </>
          ) : <p className="mt-2">Add your Mapiles agent code first. <Link href="/account/referrals" className="inline-flex min-h-11 items-center font-bold text-primary underline">Add the code</Link></p>}
        </section>
      )}
      <section aria-labelledby="list"><h2 id="list" className="text-xl font-extrabold text-primary">Buyers</h2>
        {!list?.length ? <p className="card mt-3 p-4 text-muted">No buyer details yet.</p> : <ul className="mt-3 space-y-3">{list.map((b) => <BuyerRow key={b.id} b={b} />)}</ul>}
      </section>
      <p className="rounded-2xl bg-bg-soft p-4 text-[15px]"><b>Keep these private.</b> Use them only to help this buyer pay for a property. Do not send screenshots or share them in group chats. Each time you open one, it is recorded.</p>
    </div>
  );
}
