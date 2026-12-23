import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SiteMonitor } from "@/components/SiteMonitor";
import { NavTrail } from "@/components/NavTrail";
import "./globals.css";
import "./ridesafe/ridesafe.css";
import { Header } from "@/components/Header";
import { NewVersionReload } from "@/components/NewVersionReload";
import { Footer } from "@/components/Footer";
import { PageShareBar } from "@/components/PageShareBar";
import { RegisterSW } from "@/components/RegisterSW";
import { EmailLinkSignIn } from "@/components/EmailLinkSignIn";
import { KaFlameFab } from "@/components/KaFlameFab";
import { MemberBottomBar } from "@/components/shell/MemberTabsNav";
import { inboxCount, latestFeedAt, menuMember, shellSession, unreadMessages } from "@/lib/member-shell-data";
import { cookies } from "next/headers";
import { getDict, getLang } from "@/lib/i18n";
import { FOUNDERS, ORG, PURPOSE, TAGLINES } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(ORG.url),
  title: { default: "FLAME PH — Build Ecosystem. Fuel Leaders. Empower Entrepreneurs.", template: "%s · FLAME PH" },
  description: PURPOSE,
  applicationName: "FLAME PH",
  manifest: "/manifest.webmanifest",
  openGraph: { type: "website", siteName: "FLAME PH", locale: "en_PH" },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "FLAME PH", statusBarStyle: "default" },
  other: { "facebook-domain-verification": "frcnnn2y9v97rkwnrp0hol4i143mk6" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Phase 8: lets the phone report its safe areas (home indicator, notch, rounded corners) so the bottom bar, the menu and
  // the Create sheet sit clear of them; without it iPhones report 0 and the tab labels can sit on the home indicator.
  viewportFit: "cover",
  // One light theme for everyone, iPhones and Safari in dark mode included (owner, 16 Dec 2026).
  themeColor: "#ffffff",
  colorScheme: "light",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "NGO",
  name: "FLAME PH",
  legalName: ORG.legalName,
  alternateName: ["Founders and Leaders Advancing MSME Ecosystem in the Philippines", "FAME PH"],
  url: ORG.url,
  logo: `${ORG.url}/brand/flameph-logo.png`,
  slogan: TAGLINES.main,
  description: PURPOSE,
  foundingDate: ORG.secRegisteredIso,
  identifier: { "@type": "PropertyValue", propertyID: "SEC Registration No.", value: ORG.secNo },
  nonprofitStatus: "Nonprofit",
  email: ORG.emailPrimary,
  address: { "@type": "PostalAddress", streetAddress: "Greenville Subd., Barangay San Jose", addressLocality: "San Fernando City", addressRegion: "Pampanga", addressCountry: "PH" },
  founder: FOUNDERS.map((f) => ({ "@type": "Person", name: f.name, jobTitle: f.title })),
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [lang, t, c] = await Promise.all([getLang(), getDict(), cookies()]);
  const signedIn = c.getAll().some((x) => x.name.startsWith("sb-") && x.name.includes("auth-token"));
  // One header and one five-tab phone bar for everyone (owner, 22 Nov 2026). Members get their Home button, Messages,
  // Inbox and Account in the header. On phones the Menu tab opens the phone menu for everyone.
  const member = signedIn ? Boolean((await shellSession()).user) : false;
  const [unread, inbox, latest, menu] = member ? await Promise.all([unreadMessages(), inboxCount(), latestFeedAt(), menuMember()]) : [0, 0, null, null];
  const barMenu = { lang, labels: { menu: t.menu, close: t.close, login: t.login, account: t.account, joinFree: t.joinFree } };
  return (
    <html
      lang={lang === "fil" ? "fil" : "en-PH"}
      style={{
        ["--font-body" as string]: '"Trebuchet MS", "Segoe UI", Arial, sans-serif',
        ["--font-heading" as string]: '"Trebuchet MS", "Segoe UI", Arial, sans-serif',
      }}
    >
      <body className="min-h-screen font-sans antialiased">
        <Header member={member ? { unread, inbox, latest, staff: !!menu?.staff, workspaces: menu?.roleLinks ?? [], menu: menu ? { labels: barMenu.labels, member: { ...menu, unread } } : undefined } : undefined} />
        <main id="main">{children}</main>
        <PageShareBar />
        <Footer />
        {/* Phone bar: members Home, Workspace, Create, NegosyoDepot, MarketplacePH (owner, 16 Dec 2026; their menu button is in the header); visitors Home, Explore, Join Free, Free Tools, Menu (owner, 28 Nov 2026). */}
        {/* A sign-in cookie that no longer opens a session (expired or signed out elsewhere): visitor view, and the menu
            says so and offers Log In back to this page (mobile menu Phase 4). */}
        <MemberBottomBar menu={barMenu} member={member && menu ? { inbox, menu: { ...menu, unread } } : null} sessionEnded={signedIn && !member} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {signedIn && <KaFlameFab />}
        <RegisterSW />
        <NewVersionReload />
        <EmailLinkSignIn />
        <Analytics />
        <SiteMonitor />
        <NavTrail />
      </body>
    </html>
  );
}
