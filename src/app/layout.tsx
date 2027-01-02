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
import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import { CHAT_APP_HEADER, mainSiteBase } from "@/lib/chat-app";
import { myChatSwitches } from "@/lib/chat-switches-server";
import { ChatAppFrame, ChatAppSoon } from "@/components/chat-app/ChatAppFrame";
import { CallDock } from "@/components/messages/CallDock";
import { getDict, getLang, type Lang } from "@/lib/i18n";
import { FOUNDERS, ORG, PURPOSE, TAGLINES } from "@/lib/site";
import { HeaderMenuButton } from "@/components/shell/HeaderPhoneButtons";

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
  const [lang, t, c, head] = await Promise.all([getLang(), getDict(), cookies(), headers()]);
  // Step 11: chat.flameph.org (the middleware marks every request there). Same site, only the chat screens.
  if (head.get(CHAT_APP_HEADER) === "1") return <ChatAppRoot lang={lang} t={t} signedInCookie={c.getAll().some((x) => x.name.startsWith("sb-") && x.name.includes("auth-token"))}>{children}</ChatAppRoot>;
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
        <CallDock />
        <Analytics />
        <SiteMonitor />
        <NavTrail />
      </body>
    </html>
  );
}

/**
 * chat.flameph.org: the same pages as flameph.org/messages in the chat app's own frame (no site menus, footer or share
 * bar). The "Full chat app" switch (Admin > Chat launch) decides who sees it; it starts Off, and then the address shows
 * a short "coming soon" page with a link to Messages. Signing in works the same (same sign-in page, same pass).
 */
const EARLY_INSTALL_CATCH = "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__fpInstall=e;dispatchEvent(new Event('fp-install-ready'))})";

async function ChatAppRoot({ lang, t, signedInCookie, children }: { lang: Lang; t: Awaited<ReturnType<typeof getDict>>; signedInCookie: boolean; children: React.ReactNode }) {
  const session = signedInCookie ? await shellSession() : null;
  const user = session?.user ?? null;
  const sw = await myChatSwitches(session?.supabase ?? null, user?.id ?? null);
  const allowed = user ? sw.on.full_chat_app : sw.modes.full_chat_app !== "off";
  const mainBase = mainSiteBase();
  // Step 12 (owner, 25 Dec 2026): the same phone menu (burger) as flameph.org, so members can move across the ecosystem
  // from the chat app. Its links open on flameph.org (the chat address sends other pages there).
  const menu = user && allowed ? await menuMember() : null;
  const labels = { menu: t.menu, close: t.close, login: t.login, account: t.account, joinFree: t.joinFree };
  const burger = menu ? <HeaderMenuButton lang={lang} labels={labels} member={{ ...menu, unread: 0 }} everyWidth /> : null;
  return (
    <html lang={lang === "fil" ? "fil" : "en-PH"} style={{ ["--font-body" as string]: '"Trebuchet MS", "Segoe UI", Arial, sans-serif', ["--font-heading" as string]: '"Trebuchet MS", "Segoe UI", Arial, sans-serif' }}>
      <body className="min-h-screen font-sans antialiased">
        {/* Step 12: Chrome offers installing only once, sometimes before the page has finished loading; keep it. */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_INSTALL_CATCH }} />
        <Suspense>
          <ChatAppFrame mainBase={mainBase} signedIn={Boolean(user) && allowed} menu={burger}>
            {allowed ? children : <ChatAppSoon mainBase={mainBase} />}
          </ChatAppFrame>
        </Suspense>
        {allowed && <CallDock />}
        <RegisterSW />
        <EmailLinkSignIn />
        <SiteMonitor />
      </body>
    </html>
  );
}
