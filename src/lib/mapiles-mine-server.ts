import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidateTag } from "next/cache";
import { copyMapilesProperty } from "@/lib/mapiles-copy-server";
import { linksIn, mapilesLink } from "@/lib/mapiles-link";
import { MINE_MAX, readStorefront, saveStorefront } from "@/lib/mapiles-storefront-server";
import { look, readAutoRow } from "@/lib/mapiles-sync-server";
import { agentCode } from "@/lib/real-estate-roles";
import { copyAllowed, manilaToday, partnerReady, propertyProblem, readPartner } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";

// "Especially their own Mapiles property listings" (owner, 29 Dec 2026): an accredited sales member or an admin pastes one
// or more mapiles.ai links. A property that is already on flameph.org is simply theirs to use. A new one follows the same
// rules as the automatic posting: on the website at once when its page is clear, else it waits for an admin.

export type Added = { url: string; ok: boolean; status: string; code?: string; id?: string; title?: string; isNew?: boolean };

async function one(db: SupabaseClient, pasted: string, userId: string, agent: string | null, auto: { on: boolean; row: Awaited<ReturnType<typeof readAutoRow>>["auto"] }): Promise<Added> {
  const url = mapilesLink(pasted);
  if (!url) return { url: pasted, ok: false, status: "mapiles_link" };
  const known = async () => (await db.from("property_listings").select("id, code, title, status").eq("facts->>source", url).order("created_at").limit(1)).data?.[0];
  const there = await known();
  if (there) return { url, ok: there.status === "live" || there.status === "draft", status: there.status, code: there.code, id: there.id, title: there.title };
  if (auto.on) {
    const today = manilaToday(), found = await look(url, auto.row, today);
    if (found === null) return { url, ok: false, status: "mapiles_down" };
    if (found === "empty") return { url, ok: false, status: "mapiles_missing" };
    if (found === "gone") return { url, ok: false, status: "mapiles_sold" };
    if (found !== "unclear") {
      const code = agentCode(pasted) ?? agent, facts = { ...(found.row.facts as Record<string, string>), ...(code ? { source_ref: code, ref_by: "agent" } : {}) };
      const { data, error } = await db.from("property_listings").insert({ ...found.row, facts, created_by: userId }).select("id, code, title, status").single();
      return error || !data ? { url, ok: false, status: propertyProblem(error?.message) } : { url, ok: true, status: data.status, code: data.code, id: data.id, title: data.title, isNew: true };
    }
  }
  const r = await copyMapilesProperty(db, pasted, userId, agent);
  return r.ok ? { url, ok: true, status: "draft", code: r.code, id: r.id, title: r.title, isNew: true } : { url, ok: false, status: r.problem };
}

/** The caller must have checked isAccreditedSeller. `mine`: also remember them as this member's own listings, first on their storefront. */
export async function addMapilesLinks(db: SupabaseClient, pasted: unknown, userId: string, agent: string | null, mine: boolean): Promise<Added[]> {
  const [{ auto }, { data: broker }] = await Promise.all([readAutoRow(db), db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle()]);
  const partner = readPartner(broker?.value), on = auto.on && copyAllowed(partner) && partnerReady(partner);
  const out: Added[] = [];
  for (const link of linksIn(pasted)) out.push(await one(db, link, userId, agent, { on, row: auto }));
  const codes = out.flatMap((r) => (r.ok && r.code ? [r.code] : []));
  if (mine && codes.length) {
    const set = await readStorefront(db, userId);
    await saveStorefront(db, userId, { mine: [...new Set([...codes, ...set.mine])].slice(0, MINE_MAX) });
  }
  if (out.some((r) => r.isNew)) revalidateTag("properties");
  return out;
}
