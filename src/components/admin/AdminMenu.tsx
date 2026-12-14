"use client";

// The admin side menu with search (owner request 14 Dec 2026). The rows come from src/lib/admin/menu.ts, already
// filtered on the server to this person's roles. Search runs in the browser over that short list: nothing is sent anywhere
// while typing. "Recently opened" is kept in this browser only (localStorage).

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AdminCountKey, AdminMenuGroup } from "@/lib/admin/menu";
import { currentHref, indexEntry, searchAdmin, type AdminRow as Row } from "@/lib/admin/menu-find";

type Counts = Partial<Record<AdminCountKey, number>>;

const RECENT_KEY = "flameph-admin-recent";
const OPEN_KEY = "flameph-admin-open-groups";

function Badge({ n, label }: { n?: number; label: string }) {
  if (!n) return null;
  return <span className="count-badge ml-auto shrink-0" aria-label={`${n} waiting in ${label}`}>{n > 99 ? "99+" : n}</span>;
}

export function AdminMenu({ groups, counts, variant }: { groups: AdminMenuGroup[]; counts: Counts; variant: "phone" | "desktop" }) {
  const pathname = usePathname() ?? "/admin";
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [browseOpen, setBrowseOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const rows: Row[] = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ label: i.label, href: i.href, hint: i.hint, group: g.label, count: i.count, searchOnly: i.searchOnly }))), [groups]);
  const index = useMemo(() => groups.flatMap((g) => g.items.map((i) => indexEntry({ label: i.label, href: i.href, hint: i.hint, group: g.label, count: i.count, searchOnly: i.searchOnly }, i.keywords))), [groups]);
  const here = currentHref(rows.filter((r) => !r.searchOnly), pathname);
  const hereGroup = groups.find((g) => g.items.some((i) => !i.searchOnly && i.href === here))?.key;
  const results = useMemo(() => searchAdmin(index, query), [index, query]);

  // Remember open groups and recently opened pages in this browser.
  useEffect(() => {
    try {
      setOpen(JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}"));
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"));
    } catch { /* private mode: start fresh */ }
  }, []);
  useEffect(() => {
    if (!here) return;
    setRecent((old) => {
      const next = [here, ...old.filter((h) => h !== here)].slice(0, 5);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [here]);
  // The group of the page you are on always opens when you arrive there.
  useEffect(() => { if (hereGroup) setOpen((old) => (old[hereGroup] === false ? { ...old, [hereGroup]: true } : old)); }, [hereGroup]);
  // On phones, close the menu after moving to another page.
  useEffect(() => { setBrowseOpen(false); setQuery(""); }, [pathname]);
  useEffect(() => setActive(0), [query]);

  // "/" or Ctrl+K (Cmd+K on Mac) jumps to the search box (desktop menu only, so the shortcut has one target).
  useEffect(() => {
    if (variant !== "desktop") return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        if (!input.current || input.current.offsetParent === null) return;
        e.preventDefault();
        input.current.focus();
        input.current.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant]);

  const toggle = (key: string, value: boolean) => setOpen((old) => {
    const next = { ...old, [key]: value };
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { setQuery(""); return; }
    if (!results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % results.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + results.length) % results.length); }
    else if (e.key === "Enter") { e.preventDefault(); router.push(results[active].href); setQuery(""); input.current?.blur(); }
  };

  const totalWaiting = Object.values(counts).reduce<number>((a, b) => a + (b ?? 0), 0);
  const recentRows = recent.map((h) => rows.find((r) => r.href === h && !r.searchOnly)).filter(Boolean) as Row[];
  const listId = `admin-search-results-${variant}`;

  const search = (
    <div className="relative">
      <label htmlFor={`admin-search-${variant}`} className="sr-only">Search admin pages</label>
      <input
        ref={input}
        id={`admin-search-${variant}`}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onSearchKey}
        placeholder="Search admin pages…"
        autoComplete="off"
        role="combobox"
        aria-expanded={!!query}
        aria-controls={listId}
        aria-activedescendant={results.length ? `${listId}-${active}` : undefined}
        className="input min-h-11 w-full pr-10"
      />
      {variant === "desktop" && !query && <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line px-1.5 text-xs text-muted" aria-hidden>/</kbd>}
    </div>
  );

  const resultsList = query && (
    <div className="mt-2">
      {results.length ? (
        <ul id={listId} role="listbox" aria-label="Search results" className="space-y-0.5">
          {results.map((r, i) => (
            <li key={`${r.href}|${r.label}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link href={r.href} onClick={() => setQuery("")} onMouseEnter={() => setActive(i)} className={`flex items-start gap-2 rounded-lg px-2 py-2 ${i === active ? "bg-primary-soft" : "hover:bg-bg-soft"}`}>
                <span className="min-w-0">
                  <span className="block font-semibold">{r.label}</span>
                  <span className="block text-xs text-muted">{r.group}{r.hint ? ` · ${r.hint}` : ""}</span>
                </span>
                <Badge n={r.count && counts[r.count]} label={r.label} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p id={listId} className="px-2 py-2 text-sm text-muted">Nothing found for &ldquo;{query}&rdquo;. Try a simpler word, like inbox, members, sponsors or commissions.</p>
      )}
      {variant === "desktop" && results.length > 0 && <p className="mt-1 px-2 text-xs text-muted">↑ ↓ to choose, Enter to open, Esc to clear.</p>}
    </div>
  );

  const menu = (
    <div className="space-y-1 text-[15px]">
      {recentRows.length > 1 && (
        <div className="pb-2">
          <p className="px-2 pt-1 text-xs font-bold uppercase text-muted">Recently opened</p>
          <div className="mt-1 flex flex-wrap gap-1.5 px-1">
            {recentRows.map((r) => <Link key={r.href} href={r.href} aria-current={r.href === here ? "page" : undefined} className="chip !min-h-8 !px-2.5 !text-xs">{r.label}</Link>)}
          </div>
        </div>
      )}
      {groups.map((g) => {
        const items = g.items.filter((i) => !i.searchOnly);
        if (!items.length) return null;
        const waiting = items.reduce((a, i) => a + ((i.count && counts[i.count]) || 0), 0);
        const isOpen = open[g.key] ?? (g.key === hereGroup || g.key === "start");
        return (
          <details key={g.key} open={isOpen} data-admin-group={g.key} className="group rounded-lg" onToggle={(e) => { const v = (e.currentTarget as HTMLDetailsElement).open; if (v !== isOpen) toggle(g.key, v); }}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-2 hover:bg-bg-soft">
              <span aria-hidden className="text-muted transition-transform group-open:rotate-90">›</span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">{g.label}</span>
                <span className="block text-xs text-muted">{g.hint}</span>
              </span>
              <Badge n={waiting} label={g.label} />
            </summary>
            <ul className="mb-1 ml-4 space-y-0.5 border-l border-line pl-2">
              {items.map((i) => {
                const current = i.href === here;
                return (
                  <li key={i.href}>
                    <Link href={i.href} aria-current={current ? "page" : undefined} className={`flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 ${current ? "bg-primary-soft font-bold text-primary" : "hover:bg-bg-soft"}`}>
                      <span className="min-w-0">{i.label}</span>
                      <Badge n={i.count && counts[i.count]} label={i.label} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );

  if (variant === "phone") {
    return (
      <div className="card space-y-2 p-3 lg:hidden" data-admin-menu="phone">
        {search}
        {resultsList}
        <details className="rounded-lg" open={browseOpen} onToggle={(e) => setBrowseOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-bold">
            <span>Admin menu</span>
            {here && <span className="truncate text-sm font-normal text-muted">· {rows.find((r) => r.href === here)?.label}</span>}
            <Badge n={totalWaiting} label="the admin menu" />
          </summary>
          <div className="mt-2 max-h-[min(68vh,560px)] overflow-y-auto border-t border-line pt-2">{menu}</div>
        </details>
      </div>
    );
  }
  return (
    <div className="card hidden max-h-[calc(100vh-7rem)] overflow-y-auto p-3 lg:block" data-admin-menu="desktop">
      {search}
      {resultsList}
      {!query && <div className="mt-3">{menu}</div>}
    </div>
  );
}
