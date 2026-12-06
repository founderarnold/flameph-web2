"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as I from "@/components/icons";
import { viaGo } from "@/lib/ecosystem";
import { CREATE_ACTIONS, QUICK_SHORTCUTS, hrefFor, type IconKey } from "@/lib/mobile-menu";
import { useDialog } from "./useDialog";

const ICONS: Partial<Record<IconKey, () => React.ReactElement>> = {
  box: I.IconBox, globe: I.IconGlobe, chat: I.IconChat, hands: I.IconHands, briefcase: I.IconBriefcase, store: I.IconStore, users: I.IconUsers,
};
const QUICK_ICONS = [I.IconCart, I.IconBox, I.IconPos];

/**
 * Create (+) on the members' bottom bar: a sheet of things a member can start, each opening an existing page
 * (the page checks sign-in and permissions itself). `trigger` is the tab button.
 * Below the actions, Group Order, Fulfillment and Flame POS stay one tap away (they were bottom tabs before Phase 1).
 * Actions on MarketplacePH say so and go through the existing /go screen; nothing of MarketplacePH is copied here.
 */
export function CreateSheet({ trigger }: { trigger: (open: () => void, isOpen: boolean) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const { close, linkClick } = useDialog({ open, setOpen, panel, key: "flCreate" });
  // The mini-website builder signs in through the hub and then leaves this site: a full page load, which replaces the
  // sheet's own history entry, so Back from the builder returns to the page underneath (not to a closed sheet).
  const leave = (href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.location.replace(href);
  };
  return (
    <>
      {trigger(() => setOpen(true), open)}
      {open && createPortal(
        <div id="create-sheet" role="dialog" aria-modal="true" aria-labelledby="create-sheet-title" data-shell="create" className="fixed inset-0 z-50 flex items-end">
          <button type="button" tabIndex={-1} aria-hidden onClick={close} className="absolute inset-0 cursor-default bg-black/40" />
          <div ref={panel} className="relative mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl bg-bg pt-3 shadow-xl"
            style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))", paddingLeft: "max(1rem, env(safe-area-inset-left))", paddingRight: "max(1rem, env(safe-area-inset-right))" }}>
            <div aria-hidden className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" />
            <div className="flex items-center justify-between gap-3">
              <h2 id="create-sheet-title" className="font-display text-lg font-extrabold text-primary">Create</h2>
              <button type="button" onClick={close} data-autofocus className="btn btn-outline h-12 w-12 p-0" aria-label="Close Create">
                <svg aria-hidden width="24" height="24" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </button>
            </div>
            <ul role="list" className="mt-1 divide-y divide-line">
              {CREATE_ACTIONS.map((a) => {
                const href = a.external ? viaGo(a.href, a.label) : a.href;
                const hub = href.startsWith("/sso/");
                const Icon = a.icon ? ICONS[a.icon] : undefined;
                const body = (
                  <>
                    {Icon && <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><Icon /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{a.label}</span>
                      <span className="block text-sm text-muted">{a.text}</span>
                    </span>
                    {a.external && <span className="shrink-0 rounded-full bg-bg-soft px-2 py-0.5 text-[11px] font-bold text-muted">MarketplacePH</span>}
                  </>
                );
                const cls = "flex min-h-16 items-center gap-3 rounded-lg px-2 py-2 hover:bg-bg-soft";
                return (
                  <li key={a.label}>
                    {hub
                      ? <a href={href} onClick={leave(href)} data-create={a.label} className={cls}>{body}</a>
                      : <Link href={href} onClick={linkClick(href)} prefetch={false} data-create={a.label} className={cls}>{body}</Link>}
                  </li>
                );
              })}
            </ul>
            <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-muted">Quick access</h3>
            <ul role="list" aria-label="Quick access" className="mt-2 grid grid-cols-3 gap-2">
              {QUICK_SHORTCUTS.map((s, i) => {
                const href = hrefFor(s, true);
                const Icon = QUICK_ICONS[i];
                return (
                  <li key={s.label}>
                    <Link href={href} onClick={linkClick(href)} prefetch={false} data-create-shortcut className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-line px-1 py-2 text-center text-[13px] font-bold leading-tight hover:border-primary">
                      <span aria-hidden className="text-primary"><Icon /></span>{s.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
