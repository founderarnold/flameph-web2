"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { Avatar } from "./ui";
import * as I from "./icons";
import { ACTIONS } from "./EcosystemFrontDoor";
import { goHref, viaGo } from "@/lib/ecosystem";
import { isActive } from "@/lib/member-nav";
import { SEARCH_EXAMPLES, buildMenuIndex, searchMenu } from "@/lib/menu-search";
import type { Lang } from "@/lib/i18n";
import {
  GOAL_EXTRAS, GOAL_GROUPS, HOME_LINK, MEMBER_SHORTCUTS, MENU_TITLE, PLATFORMS, QUICK_SHORTCUTS, SECTIONS, workspaceLinksFor,
  hrefFor, visibleTo, type IconKey, type MenuLink, type MenuMember,
} from "@/lib/mobile-menu";
import type { MenuLabels } from "./MobileMenu";

// The inside of the phone menu. Loaded only when needed (when the phone is idle after the page loads, or on the first tap
// of Menu), so pages don't get heavier for people who never open it.

const ICONS: Record<IconKey, () => React.ReactElement> = {
  briefcase: I.IconBriefcase, spark: I.IconSpark, award: I.IconAward, book: I.IconBook, users: I.IconUsers, hands: I.IconHands, store: I.IconStore, id: I.IconId, home: I.IconHome, chart: I.IconChart,
  globe: I.IconGlobe, chat: I.IconChat, map: I.IconMap, calc: I.IconCalc, box: I.IconBox, file: I.IconFile,
};

/** Pages where "come back here after logging in" makes no sense. */
const NO_RETURN = ["/", "/login", "/join"];

/** The member's photo; initials when there is none or it fails to load (deleted or moved file). */
function MemberPhoto({ name, src }: { name: string; src: string | null }) {
  const [broken, setBroken] = useState(false);
  // Initials need capital letters: a name taken from an email ("new.member") becomes "New Member" here.
  if (!src || broken) return <Avatar name={name.split(/[\s._-]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")} src={null} size={48} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="ds-avatar shrink-0" style={{ width: 48, height: 48 }}><img src={src} alt="" onError={() => setBroken(true)} /></span>;
}

/** What is proven about the account, in words (not colour alone). Read only: the menu never changes it. */
function VerifiedMark({ verified, linkClick }: { verified: "business" | "email" | null; linkClick: Click }) {
  if (verified === "business") return <span data-member-verified="business" className="inline-flex items-center gap-1 font-semibold text-ok"><span aria-hidden>✓</span>Verified business</span>;
  if (verified === "email") return <span data-member-verified="email" className="inline-flex items-center gap-1 font-semibold text-ok"><span aria-hidden>✓</span>Email confirmed</span>;
  return <Link href="/account" onClick={linkClick("/account")} data-member-verified="none" className="font-semibold text-primary underline">Not verified yet</Link>;
}

/** Log Out: the existing /auth/logout (ends the session here, on every device and on the other FLAME PH sites).
 *  The button says "Logging out…" and can't be pressed twice while it works. */
function LogOut() {
  const [busy, setBusy] = useState(false);
  return (
    <form action="/auth/logout" method="post" className="mt-3" onSubmit={(e) => { if (busy) e.preventDefault(); else setBusy(true); }}>
      <button className="btn btn-outline min-h-12 w-full" aria-disabled={busy || undefined} data-logout>{busy ? "Logging out…" : "Log Out"}</button>
    </form>
  );
}
const SHORTCUT_ICONS = [I.IconCart, I.IconBox, I.IconPos];

const Chevron = ({ open }: { open: boolean }) => (
  <svg aria-hidden width="16" height="16" viewBox="0 0 12 12" className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
);

type Click = (href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void;

/** The address a row opens, without ?query or #part (what the current-page highlight compares). */
const pathOf = (link: MenuLink, signedIn: boolean) => {
  const target = hrefFor(link, signedIn);
  return (link.external ? viaGo(target, link.label) : target).split(/[?#]/)[0];
};

/**
 * Arrow keys move between the rows of the menu (Up, Down, Home, End), as in a list. Tab still works as usual.
 * Only rows that can be seen count, so closed sections are skipped.
 */
function onArrowKeys(e: React.KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const target = e.target as HTMLElement;
  if (target.matches("input, textarea")) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].filter((el) => el.offsetParent !== null);
  const i = rows.indexOf(target);
  if (i < 0) return;
  e.preventDefault();
  const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : e.key === "ArrowDown" ? Math.min(i + 1, rows.length - 1) : Math.max(i - 1, 0);
  rows[next].focus();
  rows[next].scrollIntoView({ block: "nearest" });
}

export default function MenuBody({ lang, signedIn, member, labels, linkClick, go, sessionEnded = false }: { lang: Lang; signedIn: boolean; member: MenuMember | null; labels: MenuLabels; linkClick: Click; go: (href: string) => void; sessionEnded?: boolean }) {
  const pathname = usePathname();
  /** Log In brings you back to this page afterwards (the login page's own ?next= rule, safeNext). */
  const loginHref = !pathname || NO_RETURN.includes(pathname) ? "/login" : `/login?next=${encodeURIComponent(pathname)}`;
  /** The section that holds the page you are on: it starts open, and its title is marked (Phase 2, 29 Nov 2026). */
  const currentKey = useMemo(() => {
    const has = (links: MenuLink[]) => links.some((l) => !(l.newTab || /^https?:/.test(pathOf(l, signedIn))) && isActive(pathname, pathOf(l, signedIn)));
    if (pathname === hrefFor(HOME_LINK, signedIn)) return null;
    for (const s of SECTIONS) if (s.key !== "ecosystem" && has(s.links.filter((l) => visibleTo(l, signedIn)))) return s.key;
    // My Workspaces first: its pages are more specific (e.g. /workspace/speaker sits under My Dashboard's /workspace).
    if (member && has(member.roleLinks)) return "dashboards";
    if (member && has(workspaceLinksFor(member.roleLinks))) return "workspace";
    return null;
  }, [pathname, signedIn, member]);
  const [openKey, setOpenKey] = useState<string | null>(currentKey);
  const [query, setQuery] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  // Menu search (Phase 6, owner 1 Dec 2026): the list is built once from the menu itself, for this person only (visitor,
  // member, and the dashboards their approved roles open). Typing only reads that list on the phone: no database call.
  const index = useMemo(() => buildMenuIndex({ signedIn, tier: member?.tier, roleLinks: member?.roleLinks }, ACTIONS),
    [signedIn, member?.tier, member?.roleLinks]);
  // Fast typing stays smooth: the results catch up a moment later if the phone is busy.
  const typed = useDeferredValue(query);
  const results = useMemo(() => searchMenu(index, typed), [index, typed]);
  const searching = query.trim().length > 0;
  const clearSearch = () => { setQuery(""); searchBox.current?.focus(); };
  const toggle = (k: string) => setOpenKey((cur) => (cur === k ? null : k));

  /** One menu row. Internal pages (and /go/ links to MarketplacePH and NegosyoDepot) close the menu first. */
  const row = (link: MenuLink, sub?: string, prefetch?: false) => {
    const target = hrefFor(link, signedIn);
    const href = link.external ? viaGo(target, link.label) : target;
    const newTab = link.newTab || /^https?:/.test(href);
    const on = !newTab && isActive(pathname, href.split(/[?#]/)[0]);
    const cls = `flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-[15px] leading-snug hover:bg-bg-soft focus-visible:outline-2 ${on ? "bg-primary-soft font-semibold text-primary shadow-[inset_4px_0_0_var(--color-primary)]" : "text-fg"}`;
    const body = (
      <>
        <span className="min-w-0">
          <span className="block">{link.label}</span>
          {sub && <span data-row-sub className="block text-xs text-muted">{sub}</span>}
          {on && <span className="sr-only"> (you are here)</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {on && <span aria-hidden className="hidden rounded-full bg-bg px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide min-[360px]:inline">You are here</span>}
          {link.status && <span className="rounded-full bg-bg-soft px-2 py-0.5 text-[11px] font-bold text-muted">{link.status}</span>}
          {newTab && <><span aria-hidden className="text-muted">↗</span><span className="sr-only">(opens a new tab)</span></>}
        </span>
      </>
    );
    return newTab
      ? <a href={href} target="_blank" rel="noopener" className={cls}>{body}</a>
      : <Link href={href} onClick={linkClick(href)} prefetch={prefetch} aria-current={on ? "page" : undefined} className={cls}>{body}</Link>;
  };

  /** A level-1 row that opens its level-2 links. */
  const group = (k: string, label: string, children: React.ReactNode, sub?: string, icon?: IconKey) => {
    const isOpen = openKey === k;
    const here = currentKey === k;
    const Icon = icon ? ICONS[icon] : null;
    return (
      <li key={k} className="border-b border-line">
        <button type="button" onClick={() => toggle(k)} aria-expanded={isOpen} aria-controls={`menu-${k}`} id={`menu-${k}-btn`} data-menu-section={k}
          className={`-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left text-base font-bold hover:bg-bg-soft focus-visible:outline-2 ${isOpen ? "text-primary" : ""}`}>
          {Icon && <span aria-hidden className="text-primary"><Icon /></span>}
          <span className="min-w-0 flex-1">
            <span className="block">{label}{here && <span className="sr-only"> (the page you are on is in this section)</span>}</span>
            {sub && <span className="block text-xs font-normal text-muted">{sub}</span>}
          </span>
          {here && !isOpen && <span aria-hidden title="You are in this section" className="size-2.5 shrink-0 rounded-full bg-flame" />}
          <Chevron open={isOpen} />
        </button>
        {/* Sub-links sit indented under their section, with a line on the left, so it is clear where they belong. */}
        <ul id={`menu-${k}`} role="list" aria-labelledby={`menu-${k}-btn`} hidden={!isOpen} data-menu-sub className="mb-3 ml-3 border-l-2 border-primary/25 pl-2">{children}</ul>
      </li>
    );
  };

  /** Ecosystem Platforms: each site with its logo and what it is for. */
  const platforms = (
    <li>
      <p className="px-3 text-xs text-muted">Your FLAME PH account also signs you in on MarketplacePH and NegosyoDepot.</p>
      <ul role="list" className="mt-2 grid gap-2" aria-label="FLAME PH ecosystem">
        {PLATFORMS.map((p) => {
          const body = (
            <>
              <Image src={p.logo} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-lg object-contain" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{p.name}{p.here && <span className="ml-2 text-xs font-bold uppercase text-flame-strong">You are here</span>}</span>
                <span className="block text-xs text-muted">{p.text}</span>
              </span>
              {p.newTab && <><span aria-hidden className="text-muted">↗</span><span className="sr-only">(opens a new tab)</span></>}
            </>
          );
          const cls = "flex min-h-12 items-center gap-3 rounded-xl border border-line p-2 hover:border-primary";
          if (p.here) return <li key={p.key}><div aria-current="page" className={`${cls} border-2 border-primary`}>{body}</div></li>;
          if (p.newTab) return <li key={p.key}><a href={p.href} target="_blank" rel="noopener" className={cls}>{body}</a></li>;
          const href = goHref(p.key as "marketplaceph" | "negosyodepot");
          return <li key={p.key}><Link href={href} onClick={linkClick(href)} className={cls}>{body}</Link></li>;
        })}
      </ul>
    </li>
  );

  const cards = (titles: string[]) => titles.map((t) => ACTIONS.find((a) => a.title === t)).filter((a): a is (typeof ACTIONS)[number] => !!a);

  return (
    <nav aria-label="Menu" onKeyDown={onArrowKeys} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"
      style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))", paddingLeft: "max(1rem, env(safe-area-inset-left))", paddingRight: "max(1rem, env(safe-area-inset-right))" }}>
      {/* Account (mobile menu Phase 4, owner 1 Dec 2026). Members: photo, name, tier and what is verified, then My FLAME
          Workspace, My Profile and Account settings, then their own shortcuts. Visitors: Join for Free and Log In first.
          Everything comes from the page's own sign-in check (src/app/layout.tsx); opening the menu makes no extra call. */}
      {member ? (
        <>
        <section aria-label="Your account" data-menu-account="member" className="mt-3 rounded-2xl border border-line p-3">
          <div className="flex items-center gap-3">
            <MemberPhoto name={member.name} src={member.avatar} />
            <div className="min-w-0">
              <p className="truncate font-bold" data-member-name>{member.name}</p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted">
                <span data-member-tier>{member.tier} member</span>
                <VerifiedMark verified={member.verified ?? null} linkClick={linkClick} />
              </p>
            </div>
          </div>
          {member.profileIncomplete && (
            <Link href="/account/profile" onClick={linkClick("/account/profile")} data-finish-profile className="mt-2 flex min-h-12 items-center rounded-lg bg-bg-soft px-3 text-sm font-semibold text-primary">
              Finish your profile: add your name and photo →
            </Link>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Link href="/workspace" onClick={linkClick("/workspace")} className="btn btn-primary min-h-12 px-1 text-[13px] leading-tight">My FLAME Workspace</Link>
            <Link href="/account/profile" onClick={linkClick("/account/profile")} className="btn btn-outline min-h-12 px-1 text-[13px] leading-tight">My Profile</Link>
            <Link href="/account/settings" onClick={linkClick("/account/settings")} className="btn btn-outline min-h-12 px-1 text-[13px] leading-tight">Account settings</Link>
          </div>
        </section>
          <ul role="list" aria-label="Your shortcuts" data-member-shortcuts className="mt-2 grid grid-cols-4 gap-1">
            {MEMBER_SHORTCUTS.map((s) => {
              const href = s.external ? viaGo(s.href, s.label) : s.href;
              const Icon = ICONS[s.icon ?? "chart"];
              const count = s.href === "/messages" ? member.unread ?? 0 : 0;
              return (
                <li key={s.label}>
                  <Link href={href} onClick={linkClick(href)} data-member-shortcut aria-label={count ? `${s.label}, ${count} unread` : undefined}
                    className="relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border border-line px-0 py-1.5 text-center text-[11px] font-bold leading-tight tracking-tight [overflow-wrap:anywhere] hover:border-primary min-[360px]:text-xs">
                    <span aria-hidden className="text-primary"><Icon /></span>
                    <span aria-hidden={count ? true : undefined}>{s.label}</span>
                    {count > 0 && <span aria-hidden className="absolute right-1 top-1 min-w-5 rounded-full bg-flame px-1 text-[10px] font-bold leading-5 text-white">{count > 99 ? "99+" : count}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <section aria-label="Join or log in" data-menu-account={sessionEnded ? "ended" : "guest"} className="mt-3">
          {sessionEnded && (
            <p role="status" data-session-ended className="mb-2 rounded-lg border border-line bg-bg-soft px-3 py-2 text-sm">
              <b>You were signed out.</b> Your sign-in ended or you logged out on another device. Log in again to see your account.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {sessionEnded ? (
              <>
                <Link href={loginHref} onClick={linkClick(loginHref)} className="btn btn-flame min-h-12">{labels.login}</Link>
                <Link href="/join" onClick={linkClick("/join")} className="btn btn-outline min-h-12">Join for Free</Link>
              </>
            ) : (
              <>
                <Link href="/join" onClick={linkClick("/join")} className="btn btn-flame min-h-12">Join for Free</Link>
                <Link href={loginHref} onClick={linkClick(loginHref)} className="btn btn-outline min-h-12">{labels.login}</Link>
              </>
            )}
          </div>
        </section>
      )}

      {/* Menu search (Phase 6): matches menu names, what each page is for, its category, and English or Filipino words
          (puhunan, trabaho, tipid…). Results show where each page sits in the menu. Enter opens the full site search. */}
      <form role="search" aria-label="Search the menu" className="mt-3" data-menu-search
        onSubmit={(e) => { e.preventDefault(); if (query.trim()) go(`/search?q=${encodeURIComponent(query.trim())}`); }}>
        <label htmlFor="menu-search" className="sr-only">Search the menu</label>
        <div className="relative">
          <input id="menu-search" ref={searchBox} type="search" value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" autoComplete="off"
            autoCapitalize="none" spellCheck={false} maxLength={80}
            // Escape clears the words first; a second Escape (empty box) closes the menu as before.
            onKeyDown={(e) => { if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); } }}
            placeholder="Search tools, programs, services..." aria-describedby="menu-search-hint"
            className="input min-h-12 w-full pr-12 text-base [&::-webkit-search-cancel-button]:appearance-none" />
          {searching && (
            <button type="button" onClick={clearSearch} data-clear-search aria-label="Clear search"
              className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center rounded-lg text-muted hover:text-fg focus-visible:outline-2">
              <svg aria-hidden width="20" height="20" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
            </button>
          )}
        </div>
        <p id="menu-search-hint" className="sr-only">Type in English or Filipino, for example {SEARCH_EXAMPLES.slice(0, 3).join(", ")}. Results appear below as you type.</p>
      </form>

      {/* Results do not prefetch their pages, so typing sends nothing over the network. */}
      {searching ? (
        <section aria-label="Search results" className="mt-2" data-menu-results>
          <p role="status" className="px-3 pb-1 text-xs font-semibold text-muted" data-result-count data-query={typed.trim().toLowerCase().replace(/\s+/g, " ")}>
            {results.length ? `${results.length === 20 ? "Top 20" : results.length} ${results.length === 1 ? "match" : "matches"} in the menu` : "No matches in the menu"}
          </p>
          {results.length ? (
            <ul role="list">
              {results.map((r) => (
                <li key={`${r.href}|${r.label}`} data-result={r.href}>
                  {row({ label: r.label, href: r.href, external: r.external, newTab: r.newTab, status: r.status },
                    `${r.parent}${r.alsoIn.length ? ` · also in ${r.alsoIn[0]}` : ""}`, false)}
                </li>
              ))}
            </ul>
          ) : (
            <div data-no-results className="rounded-xl border border-line bg-bg-soft px-3 py-4 text-sm">
              <p className="font-bold">Walang nahanap. Nothing in the menu matches &ldquo;{query.trim()}&rdquo;.</p>
              <p className="mt-1 text-muted">Check the spelling, use a shorter word, or try a Filipino or English word like {SEARCH_EXAMPLES.join(", ")}.</p>
              <button type="button" onClick={clearSearch} className="mt-2 font-semibold text-primary underline">Clear search and show the full menu</button>
            </div>
          )}
          <Link prefetch={false} href={`/search?q=${encodeURIComponent(query.trim())}`} onClick={linkClick(`/search?q=${encodeURIComponent(query.trim())}`)} className="mt-1 flex min-h-12 items-center rounded-lg px-3 text-sm font-bold text-primary hover:bg-primary-soft">Search all of FLAME PH for &ldquo;{query.trim()}&rdquo; →</Link>
        </section>
      ) : (
        <>
          {/* Big shortcuts: these stay one tap away after the bottom bar changed (owner, 28 Nov 2026). No Home row: the Home
              tab and the header already go home (Phase 2, owner GO 29 Nov 2026). */}
          <ul role="list" aria-label="Shortcuts" className="mt-3 grid grid-cols-3 gap-2">
            {QUICK_SHORTCUTS.map((s, i) => {
              const href = hrefFor(s, signedIn);
              const Icon = SHORTCUT_ICONS[i];
              return (
                <li key={s.label}>
                  <Link href={href} onClick={linkClick(href)} data-shortcut className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-line px-1 py-2 text-center text-[13px] font-bold leading-tight hover:border-primary">
                    <span aria-hidden className="text-primary"><Icon /></span>{s.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Goal shortcuts (Phase 3, owner 29 Nov 2026): four tiles, two per row, near the top. A tile opens its list of
              existing pages right here (the homepage goal cards plus a few pages), so there is no extra landing page.
              It shares the one-open-at-a-time rule with the sections below. */}
          <section aria-labelledby="menu-goals-h" className="mt-4" data-menu-goals>
            <h2 id="menu-goals-h" className="text-base font-extrabold text-primary">{MENU_TITLE}</h2>
            <ul role="list" className="mt-2 grid grid-cols-2 gap-2">
              {GOAL_GROUPS.map((g) => {
                const Icon = ICONS[g.icon];
                const isOpen = openKey === g.key;
                return (
                  <li key={g.key}>
                    <button type="button" onClick={() => toggle(g.key)} aria-expanded={isOpen} aria-controls="menu-goal-list" data-goal-tile={g.key}
                      className={`flex min-h-14 w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm font-bold leading-tight hover:border-primary focus-visible:outline-2 ${isOpen ? "border-2 border-primary bg-primary-soft text-primary" : "border-line"}`}>
                      <span aria-hidden className="shrink-0 text-primary"><Icon /></span>
                      <span className="min-w-0 flex-1">{g.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {(() => {
              const g = GOAL_GROUPS.find((x) => x.key === openKey);
              if (!g) return null;
              return (
                <div id="menu-goal-list" role="region" aria-label={g.label} className="mt-2 rounded-xl border border-line p-1" data-goal-list={g.key}>
                  <p className="px-3 pt-2 text-xs text-muted">{g.text}</p>
                  <ul role="list">
                    {(GOAL_EXTRAS[g.key] ?? []).filter((l) => visibleTo(l, signedIn)).map((l) => <li key={l.label}>{row(l)}</li>)}
                    {cards(g.cards).map((a) => <li key={a.title}>{row({ label: a.title, href: a.href, external: a.external })}</li>)}
                    <li className="border-t border-line">{row({ label: "See all 28 goals", href: "/start" })}</li>
                  </ul>
                </div>
              );
            })()}
          </section>

          {/* The approved order (owner, 29 Nov 2026): Home first; then, for members, their dashboards and My FLAME Workspace
              near the top; then the ten sections (the goals sit above, as tiles), ending with Ecosystem Platforms and Help & Support. */}
          <ul role="list" className="mt-4 border-t border-line">
            <li className="border-b border-line">
              {(() => {
                const href = hrefFor(HOME_LINK, signedIn);
                const on = pathname === href;
                return (
                  <Link href={href} onClick={linkClick(href)} aria-current={on ? "page" : undefined} data-menu-home
                    className={`flex min-h-12 w-full items-center gap-3 py-2 text-base font-bold ${on ? "text-primary" : ""}`}>
                    <span aria-hidden className="text-primary"><I.IconHome /></span>{HOME_LINK.label}
                  </Link>
                );
              })()}
            </li>
            {member && member.roleLinks.length > 0 && (
              group("dashboards", "My Workspaces", member.roleLinks.map((l) => <li key={l.href} data-workspace={l.href}>{row(l, l.forWho)}</li>), "Only the dashboards your approved roles and sign-ups open", "id")
            )}
            {member && (
              group("workspace", "My FLAME Workspace", workspaceLinksFor(member.roleLinks).map((l) => <li key={l.href}>{row(l)}</li>), undefined, "chart")
            )}
            {SECTIONS.map((s) => (
              group(s.key, lang === "fil" ? s.fil : s.label, s.key === "ecosystem" ? platforms : s.links.filter((l) => visibleTo(l, signedIn)).map((l) => <li key={`${l.label}-${l.href}`}>{row(l)}</li>), undefined, s.icon)
            ))}
          </ul>

          {member && <LogOut />}
        </>
      )}
    </nav>
  );
}
