"use client";
import { MobileMenu, type MenuLabels, type MenuMember } from "@/components/MobileMenu";
import type { Lang } from "@/lib/i18n";
import { CreateSheet } from "./CreateSheet";

/**
 * Members' phone header, like Facebook's (owner, 16 Dec 2026): the menu button at the top left (it replaces the FLAME PH
 * mark; the phone menu used to open from the Menu tab), and Create (+) before Search. Phones only (below 768px).
 */
export function HeaderMenuButton({ lang, labels, member, everyWidth = false }: { lang: Lang; labels: MenuLabels; member: MenuMember; everyWidth?: boolean }) {
  return (
    <MobileMenu lang={lang} signedIn member={member} labels={labels} everyWidth={everyWidth}
      trigger={(open, isOpen) => (
        <button type="button" onClick={open} aria-expanded={isOpen} aria-controls="site-menu" aria-haspopup="dialog" data-shell="menu-button"
          aria-label="Menu: all pages, tools and programs" className="btn btn-ghost -ml-2 h-11 w-11 p-0">
          <svg aria-hidden width="26" height="26" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      )} />
  );
}

export function HeaderCreateButton() {
  return (
    <div className="md:hidden">
      <CreateSheet trigger={(open, isOpen) => (
        <button type="button" onClick={open} aria-expanded={isOpen} aria-controls="create-sheet" aria-haspopup="dialog" data-shell="create-button"
          aria-label="Create: post, product, job, listing and more" className="btn btn-ghost h-11 w-11 p-0">
          <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="M12 8v8M8 12h8" />
          </svg>
        </button>
      )} />
    </div>
  );
}
