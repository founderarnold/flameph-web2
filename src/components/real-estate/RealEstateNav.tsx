"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReferredBy } from "./ReferredBy";

const LINKS = [
  { href: "/real-estate-for-msmes", label: "Overview" },
  { href: "/real-estate-for-msmes/find-property", label: "Find", more: " Property", also: "/real-estate-for-msmes/properties" },
  { href: "/real-estate-for-msmes/sell-property", label: "Sell" },
  { href: "/real-estate-for-msmes/referral-partner", label: "Referrals", also: "/real-estate-for-msmes/refer-seller" },
  { href: "/real-estate-for-msmes/careers", label: "Careers" },
];

/** All five tabs fit on the smallest phones (320px), and the page you are on is marked. */
export function RealEstateNav() {
  const pathname = usePathname();
  return (
    <>
    <nav aria-label="Real Estate for MSMEs" className="border-b border-line bg-bg-soft">
      <div className="container-x flex justify-between gap-1 py-2 sm:justify-start">
        {LINKS.map((link) => {
          const here = pathname === link.href || (link.also !== undefined && (pathname === link.also || pathname.startsWith(`${link.also}/`)));
          return (
            <Link key={link.href} href={link.href} aria-current={here ? "page" : undefined}
              className={`inline-flex min-h-11 items-center justify-center rounded-lg px-1 text-sm font-bold text-primary hover:bg-primary-soft sm:px-3 ${here ? "bg-primary-soft underline underline-offset-4" : ""}`}>
              {link.label}{link.more && <span className="sr-only sm:not-sr-only sm:whitespace-pre">{link.more}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
    <ReferredBy as="strip" />
    </>
  );
}
