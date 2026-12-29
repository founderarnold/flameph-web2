import { JoinMapiles } from "@/components/real-estate/JoinMapiles";
import { MAPILES_SIGN_UP, partnerHref } from "@/lib/real-estate-links";

/** The way into Mapiles Realty itself (owner, 29 Dec 2026): choose a position, see the work, then their own form. */
export function MapilesSignUp({ className = "", start }: { className?: string; start?: string }) {
  return (
    <section aria-label="Join Mapiles Realty Corporate H" className={`card border-2 border-primary p-5 sm:p-6 ${className}`} data-mapiles-sign-up>
      <h2 className="text-xl font-extrabold text-primary">Join Mapiles Realty Corporate H</h2>
      <p className="mt-1 text-muted">Start your own real estate work with a licensed team behind you.</p>
      <JoinMapiles signUp={MAPILES_SIGN_UP} partnerSignUp={partnerHref("accredited")} start={start} />
    </section>
  );
}
