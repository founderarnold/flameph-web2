import Link from "next/link";
import { goHref } from "@/lib/ecosystem";

/** For approved Mapiles partners: opens MarketplacePH's "post a listing" page with this property already filled in. */
export function CopyToStorefront({ code, from }: { code: string; from: string }) {
  return <Link href={goHref("marketplaceph", `/sell/property/${code}`, "Copy a property to my storefront", from)} prefetch={false} className="btn btn-outline min-h-12 w-full" data-copy-storefront={code}>Copy to my MarketplacePH storefront</Link>;
}
