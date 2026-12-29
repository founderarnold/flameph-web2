import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidateTag } from "next/cache";
import { PROPERTY_TYPES } from "@/lib/forms";
import { places } from "@/lib/mapiles-copy-server";
import { fetchLimited } from "@/lib/mapiles-fetch";
import { mapilesDraft, readMapiles } from "@/lib/mapiles-link";
import { NO_DEVELOPER, NO_SUMS, busy, looksDown, mapilesKind, planFor, readAuto, siteMapLinks, statusFor, type Auto, type Found, type Known, type Sums } from "@/lib/mapiles-sync";
import { fetchAll } from "@/lib/paging";
import { cleanProperty, copyAllowed, manilaToday, partnerReady, readPartner } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";

// flameph.org follows mapiles.ai/properties (owner, 29 Dec 2026): new properties are posted, changed ones updated, sold
// ones taken down. The admin button walks through the list in short steps; every morning a cron does the same.
// Photos stay on mapiles.ai and are shown from there, so nothing is stored twice and a new photo shows by itself.

export const AUTO_KEY = "mapiles_auto";
const SITE_MAP = "https://mapiles.ai/sitemap.xml";
const BATCH = 60, AT_ONCE = 6, LOCK_MS = 3 * 60_000;

export async function readAutoRow(db: SupabaseClient): Promise<{ auto: Auto; stamp: string | null }> {
  const { data } = await db.from("settings").select("value, updated_at").eq("key", AUTO_KEY).maybeSingle();
  return { auto: readAuto(data?.value), stamp: (data?.updated_at as string | undefined) ?? null };
}
/** Saves only when nobody else saved in between. */
export async function saveAuto(db: SupabaseClient, auto: Auto, stamp: string | null): Promise<string | null> {
  const row = { value: auto, is_public: false, updated_at: new Date().toISOString() };
  const q = stamp ? db.from("settings").update(row).eq("key", AUTO_KEY).eq("updated_at", stamp) : db.from("settings").insert({ key: AUTO_KEY, ...row });
  const { data, error } = await q.select("updated_at");
  return error || !data?.length ? null : (data[0].updated_at as string);
}

async function eachOf<T, R>(list: T[], work: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += AT_ONCE) out.push(...await Promise.all(list.slice(i, i + AT_ONCE).map(work)));
  return out;
}

/** One mapiles.ai page. null: it did not answer. "empty": it answered without a property. */
export async function look(url: string, auto: Auto, today: string): Promise<Found | "gone" | "empty" | "unclear" | null> {
  const html = await fetchLimited(url, { max: 2 * 1024 * 1024, type: /^text\/html/i, ms: 12000 });
  if (!html) return null;
  const page = readMapiles(new TextDecoder().decode(html));
  if (!page) return "empty";
  const draft = mapilesDraft(page, url, places, today);
  if (draft.problem) return draft.problem === "mapiles_sold" ? "gone" : "unclear";
  const input = cleanProperty(draft.raw, PROPERTY_TYPES, today);
  if (!input.ok) return "unclear";
  const v = input.value, developer = (page.details.Developer ?? "").trim().slice(0, 120), kind = mapilesKind(page.details["Property Type"]);
  const said = { ...draft.raw, price_on: "", admin_note: "" };
  const hash = createHash("sha256").update(JSON.stringify([said, page.photos, kind, developer, auto.agent])).digest("hex").slice(0, 24);
  const status = v.description.trim().length < 20 ? "draft" : statusFor(draft, developer, auto.developers);
  const facts = { ...v.facts, source: url, source_hash: hash, source_price: v.price ? String(v.price) : "", ...(auto.agent ? { source_ref: auto.agent } : {}), ...(kind ? { kind } : {}), ...(developer ? { developer } : {}), ...(draft.presell ? { presell: "1" } : {}) };
  return { price: v.price, hash, status, row: { ...v, facts, photos: page.photos, checked_on: today, status } };
}

export type StepResult = { ok: true; next: number | null; total: number; sums: Sums } | { ok: false; problem: string };

/** Works on the list from place `from` for about `ms`, then says where to go on. The last step also takes down what left mapiles.ai. */
export async function syncStep(db: SupabaseClient, runId: string, from: number, ms: number): Promise<StepResult> {
  const until = Date.now() + ms, today = manilaToday();
  const [{ auto, stamp }, { data: broker }] = await Promise.all([readAutoRow(db), db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle()]);
  const partner = readPartner(broker?.value);
  if (!auto.on || !copyAllowed(partner)) return { ok: false, problem: "off" };
  if (!partnerReady(partner)) return { ok: false, problem: "needs_broker" };
  if (busy(auto, runId)) return { ok: false, problem: "busy" };
  const mine = from > 0 && auto.run?.id === runId ? auto.run : { ...NO_SUMS };
  if (from > 0 && auto.run?.id !== runId) return { ok: false, problem: "busy" };
  const s: Sums = { added: mine.added, changed: mine.changed, same: mine.same, closed: mine.closed, failed: mine.failed, live: 0, waiting: 0 };
  const lock = await saveAuto(db, { ...auto, run: { ...s, id: runId, until: Date.now() + LOCK_MS } }, stamp);
  if (!lock) return { ok: false, problem: "busy" };
  const stop = async (problem: string): Promise<StepResult> => { await saveAuto(db, { ...auto, run: null }, lock); return { ok: false, problem }; };

  const map = await fetchLimited(SITE_MAP, { max: 5 * 1024 * 1024, type: /xml|text/i, ms: 15000 });
  const links = map ? siteMapLinks(new TextDecoder().decode(map)) : [];
  if (!links.length) return stop("mapiles_down");
  const rows = await fetchAll<Known>((a, b) => db.from("property_listings").select("id, status, price, facts, updated_by").not("facts->>source", "is", null).order("id").range(a, b));
  const known = new Map(rows.map((r) => [r.facts.source, r]));

  const save = async (id: string, patch: Record<string, unknown>) => { const { error } = await db.from("property_listings").update(patch).eq("id", id); if (error) { s.failed++; return false; } return true; };
  let at = from;
  while (at < links.length && (at === from || Date.now() < until)) {
    const part = links.slice(at, at + BATCH), seen = await eachOf(part, (u) => look(u, auto, today));
    if (looksDown(seen.length, seen.filter((x) => x === null || x === "empty").length)) return stop("mapiles_down");
    const add: Record<string, unknown>[] = [], same: Known[] = [], work: [Known, "change" | "close", Record<string, unknown>][] = [];
    part.forEach((url, i) => {
      const x = seen[i], k = known.get(url) ?? null;
      if (x === null || x === "empty" || x === "unclear") { s.failed++; return; }
      const plan = planFor(k, x, today);
      if (plan.act === "add") add.push((x as Found).row);
      else if (plan.act === "same" && k) same.push(k);
      else if (k && plan.patch && (plan.act === "change" || plan.act === "close")) work.push([k, plan.act, plan.patch]);
    });
    if (add.length) {
      // Someone may have pasted one of these links a moment ago.
      const { data: just } = await db.from("property_listings").select("source:facts->>source").in("facts->>source", add.map((r) => (r.facts as Record<string, string>).source));
      const there = new Set((just ?? []).map((r) => r.source));
      if (there.size) add.splice(0, add.length, ...add.filter((r) => !there.has((r.facts as Record<string, string>).source)));
    }
    if (add.length) {
      const { error } = await db.from("property_listings").insert(add);
      if (!error) s.added += add.length;
      // One bad row stops the whole group, so then they are saved one by one.
      else for (const row of add) { if ((await db.from("property_listings").insert(row)).error) s.failed++; else s.added++; }
    }
    await eachOf(work, async ([k, act, patch]) => { if (await save(k.id, patch)) s[act === "close" ? "closed" : "changed"]++; });
    for (const [list, patch] of [[same.filter((k) => k.price), { checked_on: today, price_on: today }], [same.filter((k) => !k.price), { checked_on: today }]] as const) {
      if (list.length) await db.from("property_listings").update(patch).in("id", list.map((k) => k.id));
    }
    s.same += same.length;
    at += part.length;
  }
  const done = at >= links.length;
  if (done) {
    // Taken off mapiles.ai: looked up once more before it is taken down here. Never when half the list is suddenly missing.
    const listed = new Set(links), left = rows.filter((r) => (r.status === "live" || r.status === "draft") && !listed.has(r.facts.source));
    if (left.length <= Math.max(20, rows.length / 2)) {
      await eachOf(left, async (r) => {
        const html = await fetchLimited(r.facts.source, { max: 2 * 1024 * 1024, type: /^text\/html/i, ms: 12000 });
        if (!html || readMapiles(new TextDecoder().decode(html))) return;
        const plan = planFor(r, "gone", today);
        if (plan.patch && await save(r.id, plan.patch)) s.closed++;
      });
    }
    const count = async (status: string) => (await db.from("property_listings").select("id", { count: "exact", head: true }).eq("status", status)).count ?? 0;
    [s.live, s.waiting] = await Promise.all([count("live"), count("draft")]);
  }
  // Read again: the switch or the developers may have been changed while this step was working.
  const { auto: latest, stamp: when } = await readAutoRow(db);
  await saveAuto(db, done ? { ...latest, run: null, last: { ...s, at: new Date().toISOString(), total: links.length } } : { ...latest, run: { ...s, id: runId, until: Date.now() + LOCK_MS } }, when);
  revalidateTag("properties");
  return { ok: true, next: done ? null : at, total: links.length, sums: s };
}

/** The whole list in one go, for the daily cron. */
export async function syncAll(db: SupabaseClient, ms: number): Promise<StepResult> {
  const id = `cron-${Date.now()}`, end = Date.now() + ms;
  let from = 0, last: StepResult = { ok: false, problem: "off" };
  while (Date.now() < end) {
    last = await syncStep(db, id, from, 40_000);
    if (!last.ok || last.next === null) return last;
    from = last.next;
  }
  return last;
}

/** Pre-selling homes that wait because their developer is not confirmed, per developer, most first. */
export async function waitingDevelopers(db: SupabaseClient, confirmed: string[]): Promise<{ name: string; count: number; on: boolean }[]> {
  const rows = await fetchAll<{ developer: string | null }>((a, b) => db.from("property_listings").select("developer:facts->>developer").eq("facts->>presell", "1").in("status", ["draft", "live"]).order("id").range(a, b));
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.developer || NO_DEVELOPER, (n.get(r.developer || NO_DEVELOPER) ?? 0) + 1);
  return [...n].map(([name, count]) => ({ name, count, on: confirmed.includes(name) })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
