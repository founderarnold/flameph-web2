import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PROVINCES } from "@/content/ph-provinces";
import { PROPERTY_TYPES } from "@/lib/forms";
import { fetchLimited } from "@/lib/mapiles-fetch";
import { mapilesDraft, mapilesLink, mapilesNote, readMapiles, type Places } from "@/lib/mapiles-link";
import { agentCode } from "@/lib/real-estate-roles";
import { TOWNS, matchTown } from "@/lib/ph-towns";
import { cleanProperty, copyAllowed, manilaToday, propertyProblem, readPartner } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";
import { savePropertyPhoto } from "@/lib/property-photo-server";

// "Paste a mapiles.ai link" (owner request, 28 Dec 2026). One property at a time, only after someone recorded that Mapiles
// allows it, and always saved as a draft that an admin checks before it goes on the website.

// Names mapiles.ai still writes the old way.
const OLD: Record<string, string> = { ncr: "Metro Manila", baliuag: "Baliwag" };
const now = (name: string) => OLD[name.trim().toLowerCase()] ?? name;
export const places: Places = {
  province: (name) => PROVINCES.find((p) => p.toLowerCase() === now(name).trim().toLowerCase()) ?? null,
  city: (province, name) => matchTown(province, now(name)),
  towns: (province) => TOWNS[province] ?? [],
};

export type CopyResult = { ok: true; id: string; code: string; title: string; photos: number } | { ok: false; problem: string; id?: string };

/**
 * The caller must have checked that this person may copy properties. The agent code in the pasted link says whose listing
 * it is; without one, `agent` is used (the partner's own code, or the code of the agent who invited them).
 */
export async function copyMapilesProperty(db: SupabaseClient, pasted: unknown, userId: string, agent?: string | null): Promise<CopyResult> {
  const no = (problem: string, id?: string): CopyResult => ({ ok: false, problem, id });
  const { data: setting } = await db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle();
  if (!copyAllowed(readPartner(setting?.value))) return no("mapiles_permission");
  const url = mapilesLink(pasted), from = agentCode(pasted) ?? agent ?? null;
  if (!url) return no("mapiles_link");
  const { data: twice, error: readError } = await db.from("property_listings").select("id").eq("facts->>source", url).limit(1);
  if (readError) return no(propertyProblem(readError.message));
  if (twice?.length) return no("mapiles_twice", twice[0].id);

  const html = await fetchLimited(url, { max: 2 * 1024 * 1024, type: /^text\/html/i, ms: 12000 });
  if (!html) return no("mapiles_down");
  const page = readMapiles(new TextDecoder().decode(html));
  if (!page) return no("mapiles_missing");
  const today = manilaToday();
  const draft = mapilesDraft(page, url, places, today);
  if (draft.problem) return no(draft.problem);

  // Four at a time, kept in Mapiles' order.
  const saved: (string | null)[] = [];
  for (let i = 0; i < page.photos.length; i += 4) {
    saved.push(...await Promise.all(page.photos.slice(i, i + 4).map(async (src) => {
      // Some of its photos (.jfif) come without a kind. Saving them again is what checks that they really are photos.
      const get = () => fetchLimited(src, { max: 12 * 1024 * 1024, type: /^(image\/|application\/octet-stream|$)/i, ms: 12000 });
      const bytes = (await get()) ?? (await get());
      return bytes ? savePropertyPhoto(db, bytes).catch(() => null) : null;
    })));
  }
  const photos = saved.filter((p): p is string => Boolean(p));
  const missed = saved.length - photos.length;
  const notes = missed ? [`${missed} of ${saved.length} photos could not be copied. Add them below.`, ...draft.notes] : draft.notes;

  const input = cleanProperty({ ...draft.raw, admin_note: mapilesNote(url, today, notes) }, PROPERTY_TYPES, today);
  if (!input.ok) return no("mapiles_incomplete");
  const { data, error } = await db.from("property_listings")
    .insert({ ...input.value, facts: { ...input.value.facts, source: url, ...(from ? { source_ref: from } : {}) }, photos, created_by: userId, updated_by: userId }).select("id, code").single();
  if (error || !data) return no(propertyProblem(error?.message));
  return { ok: true, id: data.id, code: data.code, title: input.value.title, photos: photos.length };
}
