import Link from "next/link";
import { goHref } from "@/lib/ecosystem";

export const storefrontHref = (code: string, from: string) => goHref("marketplaceph", `/sell/property/${code}`, "Add a property to my storefront", from);
/** For admins and accredited Mapiles sales members: MarketplacePH adds this property to their own store by itself, and sets the store up first when there is none. */
export function CopyToStorefront({ code, from, main }: { code: string; from: string; main?: boolean }) {
  return <Link href={storefrontHref(code, from)} prefetch={false} className={`btn min-h-12 w-full ${main ? "btn-primary" : "btn-outline"}`} data-copy-storefront={code}>Add to my MarketplacePH storefront</Link>;
}
