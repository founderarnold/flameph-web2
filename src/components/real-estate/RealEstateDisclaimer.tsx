import { getPartner } from "@/lib/properties-server";
import { manilaToday, partnerReady } from "@/lib/properties";
import { postNotes } from "@/lib/real-estate-roles";

/** At the end of every real estate page: who is and isn't licensed, and what is not promised. */
export async function RealEstateDisclaimer() {
  const partner = await getPartner();
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-6 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" data-real-estate-disclaimer>
      <p><strong>Who you are dealing with:</strong> Properties here are posted for affiliate marketing of Mapiles Realty. {postNotes(partnerReady(partner, manilaToday()) ? partner : null).slice(1).join(" ").replace("The person who shared it is", "Someone who shares a property is")}</p>
      <p className="mt-2"><strong>Important:</strong> Property information, pricing, availability, financing options and promotions are subject to verification and may change. Real-estate transactions and regulated activities are handled by the appropriate authorized professionals and organizations. Nothing on this page guarantees property availability, financing approval, investment returns, transaction approval, referral income or employment.</p>
    </div>
  );
}
