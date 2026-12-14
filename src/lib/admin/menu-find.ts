// Admin menu search and "which page am I on" (owner request 14 Dec 2026). Pure functions, used by
// src/components/admin/AdminMenu.tsx in the browser. Nothing is sent anywhere while typing.
import { normalize } from "@/lib/menu-search";
import type { AdminCountKey } from "@/lib/admin/menu";

export type AdminRow = { label: string; href: string; hint?: string; group: string; count?: AdminCountKey; searchOnly?: boolean };
export type AdminIndexEntry = { row: AdminRow; label: string; rest: string };
type Row = AdminRow;

/** One search entry per row: the name, and the group + hint + extra words, in the same normalized form as the phone menu search. */
export function indexEntry(row: AdminRow, keywords = ""): AdminIndexEntry {
  return { row, label: normalize(row.label), rest: normalize(`${row.group} ${row.hint ?? ""} ${keywords}`) };
}

/** The menu row for this page: the longest menu address the current page starts with (rows with ?filters only match exactly). */
export function currentHref(rows: Row[], pathname: string): string | null {
  let best: string | null = null;
  for (const r of rows) {
    if (r.href.includes("?")) continue;
    const p = r.href;
    if (pathname === p || (p !== "/admin" && pathname.startsWith(`${p}/`))) if (!best || p.length > best.length) best = p;
  }
  return best;
}

/** Every typed word must appear at the start of a word in the name, the group, the hint or the extra words. Name matches first. */
export function searchAdmin(index: AdminIndexEntry[], query: string, limit = 12): Row[] {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (!terms.length) return [];
  const out: { row: Row; score: number; i: number }[] = [];
  index.forEach(({ row, label, rest }, i) => {
    let score = 0;
    for (const t of terms) {
      if (label === t) score += 10;
      else if (label.startsWith(t)) score += 8;
      else if (` ${label}`.includes(` ${t}`)) score += 6;
      else if (` ${rest}`.includes(` ${t}`)) score += 2;
      else if (t.length >= 4 && `${label} ${rest}`.includes(t)) score += 1; // part of a word, e.g. "mission" in commissions
      else return;
    }
    if (row.searchOnly) score -= 0.5; // the main pages before their deeper pages
    out.push({ row, score, i });
  });
  return out.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map((x) => x.row);
}

