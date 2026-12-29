import { MAPILES_SIGN_UP } from "@/lib/real-estate-links";

/** The way into Mapiles Realty itself (owner, 29 Dec 2026): their own form, for people who want to be accredited. */
export function MapilesSignUp({ className = "" }: { className?: string }) {
  return (
    <section aria-label="Join Mapiles Realty Corporate H" className={`card border-2 border-primary p-5 sm:p-6 ${className}`} data-mapiles-sign-up>
      <h2 className="text-xl font-extrabold text-primary">Join Mapiles Realty Corporate H</h2>
      <p className="mt-1 text-muted">Want to be an accredited referral partner? Sign up at associate or manager level on the Mapiles form.</p>
      <a href={MAPILES_SIGN_UP} target="_blank" rel="noopener" className="btn btn-flame mt-4 min-h-12 w-full sm:w-auto">Sign up with Mapiles Realty ↗</a>
      <p className="mt-2 text-sm text-muted">Opens mapiles.ai. Their team reviews your application and explains the accreditation agreement.</p>
    </section>
  );
}
