"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FEED, TABS, TOP_LEVEL, VISITOR_TABS, activeTab, activeVisitorTab, type Tab } from "@/lib/member-shell";
import { TabIcon } from "./TabIcon";
import { CreateSheet } from "./CreateSheet";
import { scrollBehavior } from "./motion";
import { MobileMenu, type MenuLabels, type MenuMember } from "@/components/MobileMenu";
import { CountBadge } from "@/components/ui";
import { useLiveCount } from "./LiveCount";
import type { Lang } from "@/lib/i18n";

/** Set (per browser tab) once a member page has opened, so the Home step below is added only on the first page of a visit. */
const VISIT = "flInApp";
/** Marks the Home step added under a top-level page that was opened first. */
const SEED = "flFeedSeed";

/**
 * The phone's back button on a top-level member page returns to the feed, not out of the app.
 *
 * Fix (owner, 22 Dec 2026, "taps go back to the Home screen"): this used to listen to every popstate on a top-level
 * page and send the member to the feed when the history entry was not marked. Two things fire popstate or remove the
 * mark without the member pressing Back: tapping an in-page section link (#notifications, #requests, #leads, #quotes
 * on the Inbox), and Next.js itself, which rewrites the history entry (dropping the mark) after every refresh, form
 * save and page update. So Workspace, Inbox, Notifications and Requests kept jumping to Home.
 *
 * Now nothing listens to popstate. Only when a top-level page is the FIRST page opened in this browser tab (from a
 * phone notification, a link in another app, or the home-screen icon) do we slip a Home step underneath it, once.
 * Back from it then opens the feed; in every other case Back simply goes to the page the member came from.
 */
export function useBackToFeed() {
  useEffect(() => {
    let first = false;
    try { first = !window.sessionStorage.getItem(VISIT); window.sessionStorage.setItem(VISIT, "1"); } catch { return; }
    if (!first) return;
    // The address bar, not the route: /fulfillment and /pos are served by the member pages under /m/.
    if (!TOP_LEVEL.includes(window.location.pathname) || window.history.state?.[SEED]) return;
    const here = window.location.href;
    const state = window.history.state;
    // The Home step carries no Next.js page data, so Back to it loads the feed fresh. "_N" makes Next.js leave this
    // one history call alone (otherwise it would also move its own router to the feed's address).
    window.history.replaceState({ _N: true, [SEED]: true }, "", FEED);
    window.history.pushState(state, "", here);
  }, []);
}

/**
 * Tapping the tab you are already on (owner, 22 Dec 2026: it used to jump to the Home feed, even from Inbox, Requests
 * or Account): on the tab's own page it scrolls back to the top; on a page inside the tab it opens the tab's page.
 */
function useTabClick() {
  const pathname = usePathname();
  const router = useRouter();
  const current = activeTab(pathname);
  return (href: string) => (e: React.MouseEvent) => {
    if (current?.href !== href) return;
    e.preventDefault();
    if (pathname === href) window.scrollTo({ top: 0, behavior: scrollBehavior() });
    else router.push(href);
  };
}

/** Text fields that bring up the phone's keyboard (not buttons, checkboxes, pickers or file inputs). */
const TYPING = /^(text|search|email|tel|url|password|number)$/;
const typesText = (el: Element | null) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable) || (el instanceof HTMLInputElement && TYPING.test(el.type) && !el.readOnly);

/**
 * True while the on-screen keyboard is up for a text field on a touch screen. The bar then slides out of the way, so it
 * never sits on top of the field being typed in or rides above the keyboard (Android browsers that shrink the page do
 * that). It comes back when the keyboard goes away or the field loses focus. A field that is only focused (a form that
 * focuses itself on load, with no keyboard shown) keeps the bar. Mouse and physical keyboard (pointer: fine) keep it too.
 * The keyboard is detected by the visible area shrinking well below the tallest height seen at this width (works for
 * both kinds of phone browser: those that shrink only the visible area, and those that shrink the whole page).
 */
export function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const touch = window.matchMedia("(pointer: coarse)");
    const vv = window.visualViewport;
    let width = window.innerWidth, tallest = Math.max(window.innerHeight, vv?.height ?? 0);
    const update = () => {
      if (window.innerWidth !== width) { width = window.innerWidth; tallest = 0; } // turned sideways: measure again
      const seen = vv ? vv.height : window.innerHeight;
      const keyboard = vv ? seen < tallest - 120 : true; // no visualViewport (old browsers): a focused field is enough
      tallest = Math.max(tallest, window.innerHeight, seen);
      setTyping(touch.matches && typesText(document.activeElement) && keyboard);
    };
    // focusout fires before the next field's focusin; wait a tick so moving between fields doesn't flash the bar.
    const later = () => window.setTimeout(update, 0);
    update();
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    vv?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
      vv?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return typing;
}

/**
 * The bar's frame: fixed to the bottom on phones, clear of the home indicator and of the rounded corners and notch in
 * landscape (safe areas), and hidden while typing (see useTyping). `inert` keeps the hidden bar out of reach.
 */
function Bar({ label, visitor, children }: { label: string; visitor?: boolean; children: React.ReactNode }) {
  const typing = useTyping();
  return (
    <nav aria-label={label} data-shell="bottom-bar" data-visitor={visitor || undefined} data-typing={typing || undefined} inert={typing || undefined}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 backdrop-blur transition-transform duration-150 motion-reduce:transition-none md:hidden ${typing ? "translate-y-full" : ""}`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      <ul className="grid grid-cols-5">{children}</ul>
    </nav>
  );
}

const tabClass = (active: boolean) =>
  `relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold leading-tight tracking-tight whitespace-nowrap min-[360px]:text-xs ${active ? "text-primary before:absolute before:inset-x-3 before:top-0 before:h-[3px] before:rounded-b-full before:bg-primary" : "text-muted"}`;

export type BarMenu = { lang: Lang; labels: MenuLabels };

/**
 * The five-tab bottom bar on phones and folding phones (below 768px). Hidden from 768px up, where the header menus take over.
 * Members: Home, Workspace, Create (+), NegosyoDepot, MarketplacePH (owner, 16 Dec 2026; members open the phone menu
 * with the button at the top left of the header). Visitors: Home, Explore, Join Free, Free Tools, Menu (owner, 28 Nov 2026). Labels never wrap or cut off; each tap target is at least 56px tall.
 */
export function MemberBottomBar({ menu, member, sessionEnded = false }: { menu: BarMenu; member?: { inbox: number; menu: MenuMember } | null; sessionEnded?: boolean }) {
  return member ? <MemberBar member={member} /> : <VisitorBar menu={menu} sessionEnded={sessionEnded} />;
}

function MenuTab({ menu, member, t, sessionEnded = false }: { menu: BarMenu; member: MenuMember | null; t: Tab; sessionEnded?: boolean }) {
  return (
    <MobileMenu lang={menu.lang} signedIn={!!member} member={member} labels={menu.labels} sessionEnded={sessionEnded}
      trigger={(open, isOpen) => (
        <button type="button" onClick={open} aria-expanded={isOpen} aria-controls="site-menu" aria-haspopup="dialog" data-tab={t.key} aria-label="Menu: all pages, tools and programs" className={tabClass(isOpen)}>
          <TabIcon k={t.key} />
          <span data-tab-label aria-hidden>{t.label}</span>
        </button>
      )} />
  );
}

/** The logos of the two ecosystem sites on their tabs (owner, 16 Dec 2026). */
const APP_LOGO = { negosyodepot: "/ecosystem/icons/negosyodepot.webp", marketplaceph: "/ecosystem/icons/marketplaceph.webp" } as const;

function MemberBar({ member }: { member: { inbox: number; menu: MenuMember } }) {
  const pathname = usePathname();
  const inboxNow = useLiveCount("inbox", member.inbox); // stays current without reloading (src/lib/live-counts.ts)
  const onTab = useTabClick();
  useBackToFeed();
  const current = activeTab(pathname);
  return (
    <Bar label="Member tabs">
        {TABS.map((t) => {
          const active = current?.key === t.key;
          if (t.key === "create") {
            return (
              <li key={t.key} className="min-w-0">
                <CreateSheet trigger={(open, isOpen) => (
                  <button type="button" onClick={open} aria-expanded={isOpen} aria-controls="create-sheet" aria-haspopup="dialog" data-tab={t.key} data-active={active || undefined} className={tabClass(active || isOpen)}>
                    <span className="-my-[5px] flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white"><TabIcon k={t.key} /></span>
                    <span data-tab-label>{t.label}</span>
                  </button>
                )} />
              </li>
            );
          }
          const href = t.href!;
          if (t.app) {
            // NegosyoDepot and MarketplacePH open through the /go screen, which signs the member in on that site.
            return (
              <li key={t.key} className="min-w-0">
                <Link href={href} prefetch={false} data-tab={t.key} aria-label={`${t.label} (opens ${t.label}.com)`} className={tabClass(false)}>
                  <Image src={APP_LOGO[t.app]} alt="" width={22} height={22} className="h-[22px] w-[22px] rounded-md object-contain" />
                  {/* Two short lines, so the full names fit on the narrowest phones (320px). */}
                  <span data-tab-label className="block text-center text-[10.5px] leading-[1.05] min-[360px]:text-[11px]">{t.lines?.[0]}<br />{t.lines?.[1]}</span>
                </Link>
              </li>
            );
          }
          // The inbox count now shows on Workspace (the Inbox tab made way for NegosyoDepot, owner 16 Dec 2026).
          const inbox = t.key === "workspace" ? inboxNow : 0;
          return (
            <li key={t.key} className="min-w-0">
              <Link href={href} prefetch={false} onClick={onTab(href)} aria-current={active ? "page" : undefined} data-tab={t.key}
                aria-label={inbox ? `${t.label}, ${inbox} new in your inbox` : undefined} className={tabClass(active)}>
                <TabIcon k={t.key} />
                {inbox > 0 && <span aria-hidden className="absolute left-1/2 top-1 ml-1.5"><CountBadge count={inbox} label="new in your inbox" /></span>}
                <span data-tab-label>{t.label}</span>
              </Link>
            </li>
          );
        })}
    </Bar>
  );
}

function VisitorBar({ menu, sessionEnded }: { menu: BarMenu; sessionEnded: boolean }) {
  const pathname = usePathname();
  const current = activeVisitorTab(pathname);
  return (
    <Bar label="Quick links" visitor>
        {VISITOR_TABS.map((t) => {
          if (t.key === "menu") return <li key={t.key} className="min-w-0"><MenuTab menu={menu} member={null} t={t} sessionEnded={sessionEnded} /></li>;
          const active = current?.key === t.key;
          return (
            <li key={t.key} className="min-w-0">
              <Link href={t.href!} prefetch={false} aria-current={active ? "page" : undefined} data-tab={t.key} className={tabClass(active)}>
                <TabIcon k={t.key} />
                <span data-tab-label>{t.label}</span>
              </Link>
            </li>
          );
        })}
    </Bar>
  );
}
