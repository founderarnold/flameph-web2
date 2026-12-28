import Link from "next/link";
import { CountOpen } from "@/components/share/CountOpen";
import { AuthForm } from "@/components/AuthForm";
import { meta } from "@/lib/meta";
import { safeNext } from "@/lib/safe-next";

export const metadata = meta("Join free", "Become a free FLAME PH member in under a minute.", "/join");

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; ref?: string }> }) {
  const { next, ref } = await searchParams;
  const referral = ref && /^FP-\d{1,10}$/i.test(ref) ? ref.toUpperCase() : undefined;
  return (
    <section className="container-x py-10">
      {/* My links: counts the invite link as opened. Someone who came from an offer link was already counted there. */}
      {referral && !next?.startsWith("/s/") && <CountOpen kind="invite" code={referral} />}
      <div className="mx-auto max-w-md">
        <p className="font-display font-bold text-flame-strong">Libre ang pagsali</p>
        <h1 className="text-3xl font-extrabold text-primary">Join FLAME PH</h1>
        {referral && <p className="mt-2 rounded-lg bg-ok-soft px-3 py-2 text-sm font-semibold text-ok">You were invited by member {referral}.</p>}
        <p className="mt-2 text-muted">Join the community free—no card, no payment. Google takes one tap after you turn on switch 1.</p>
        <div className="card mt-6 p-5"><AuthForm mode="join" referral={referral} next={safeNext(next, "/welcome")} /></div>
        <p className="mt-4 text-center">Already a member? <Link href="/login" className="font-semibold text-mph underline">Log in</Link></p>
      </div>
    </section>
  );
}
