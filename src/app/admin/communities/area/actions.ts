"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { KINDS, METRICS, PLATFORM_KEYS, SCOPES, checkUrl, communityErrorKey, parseCount, type AreaCommunity } from "@/lib/communities";

// "My area's communities" (Community Reach Phase 6, 0056; owner decisions 18 Dec 2026). Chapter leaders manage their own
// chapter's communities: add hidden drafts, edit their drafts, and type new counts that wait for an admin's approval.
// The database checks the chapter on every call (community_area_*); these call it with the leader's own sign-in.

const AREA = ["super_admin", "admin", "chapter_leader"] as const;
const BASE = "/admin/communities/area";
const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const on = (fd: FormData, k: string) => fd.get(k) === "on";
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const go = (to: string, q: string, hash = ""): never => {
  revalidatePath("/admin/communities");
  revalidateTag("stats");
  return redirect(`${to}${to.includes("?") ? "&" : "?"}${q}${hash}`);
};
const manilaInput = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(`${v}:00+08:00`).toISOString() : null);
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Add a community for the leader's chapter (always a hidden Draft), or edit one of their drafts. */
export async function saveAreaCommunity(fd: FormData) {
  const ctx = await adminContext([...AREA]);
  const id = uuid(s(fd.get("id"), 40));
  const here = id ? `${BASE}/${id}` : `${BASE}/new`;
  const platform = s(fd.get("platform"), 20), kind = s(fd.get("kind"), 20), metric = s(fd.get("metric"), 20);
  const name = s(fd.get("name"), 120), chapter = uuid(s(fd.get("chapter_id"), 40));
  if (!chapter) go(here, "err=bad_chapter");
  if (!(PLATFORM_KEYS as string[]).includes(platform) || !(kind in KINDS) || !(metric in METRICS)) go(here, "err=bad_input");
  if (name.length < 2) go(here, "err=name");
  if (platform === "other" && s(fd.get("platform_name"), 40).length < 2) go(here, "err=other_name");
  const url = checkUrl(platform, s(fd.get("url"), 500));
  if (!url.ok) go(here, "err=bad_url");
  const scope = s(fd.get("scope"), 20);
  const payload = {
    chapter_id: chapter, name, platform, kind, metric, url: url.ok ? url.url : "",
    platform_name: platform === "other" ? s(fd.get("platform_name"), 40) : "", account_id: s(fd.get("account_id"), 120),
    description: s(fd.get("description"), 400), category: s(fd.get("category"), 60), scope: scope in SCOPES ? scope : "national",
    region: s(fd.get("region"), 80), province: s(fd.get("province"), 80), city: s(fd.get("city"), 80),
  };
  const { data, error } = await ctx.supabase.rpc("community_area_save", { p_id: id, p: payload });
  if (error) go(here, `err=${communityErrorKey(error.message)}`);
  await ctx.audit(id ? "community_area_edit" : "community_area_add", "social_communities", data as string, { chapter_id: chapter, platform, kind, url: payload.url });
  go(`${BASE}/${data}`, `done=${id ? "saved" : "added"}`);
}

/** The communities this person may count right now (the database decides: own chapter, or every one for admins). */
async function myArea(ctx: Awaited<ReturnType<typeof adminContext>>) {
  const { data, error } = await ctx.supabase.rpc("community_area_list");
  return { list: (data ?? []) as AreaCommunity[], error };
}

/** One community's new count, with an optional screenshot (kept private). Waits for an admin's approval. */
export async function recordAreaCount(fd: FormData) {
  const ctx = await adminContext([...AREA]);
  const id = uuid(s(fd.get("id"), 40));
  if (!id) go(BASE, "err=bad_input");
  const here = `${BASE}/${id}`;
  const count = parseCount(s(fd.get("count"), 20));
  if (count === null) go(here, "err=bad_count", "#count");
  // Check the community is in this person's area BEFORE storing their screenshot.
  const { list, error: listError } = await myArea(ctx);
  if (listError) go(here, `err=${communityErrorKey(listError.message)}`, "#count");
  if (!list.some((c) => c.id === id)) go(BASE, "err=not_allowed");
  let evidence: string | null = null;
  const f = fd.get("evidence");
  if (f instanceof File && f.size > 0) {
    if (!IMAGE_TYPES.includes(f.type) || f.size > 4 * 1024 * 1024) go(here, "err=upload", "#count");
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
    const path = `community-evidence/${id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const { error } = await ctx.db.storage.from("private-docs").upload(path, f as File, { contentType: (f as File).type, upsert: false });
    if (error) go(here, "err=upload", "#count");
    evidence = path;
  }
  const method = s(fd.get("method"), 30);
  const { error } = await ctx.supabase.rpc("community_area_record_counts", { p_rows: [{
    id, count, approximate: on(fd, "approximate"), observed_at: manilaInput(s(fd.get("observed_at"), 20)),
    method: evidence ? "screenshot" : ["manual_check", "platform_insights", "other"].includes(method) ? method : "manual_check",
    evidence_path: evidence, note: s(fd.get("note"), 500),
  }] });
  if (error) go(here, `err=${communityErrorKey(error.message)}`, "#count");
  await ctx.audit("community_area_count", "social_communities", id!, { count, approximate: on(fd, "approximate"), evidence: !!evidence, admin: ctx.isAdmin });
  go(here, `done=${ctx.isAdmin ? "counted_admin" : "counted"}`, "#count");
}

/** Every number typed on the area list, sent together (all or nothing). Blank boxes are skipped. */
export async function recordAreaCounts(fd: FormData) {
  const ctx = await adminContext([...AREA]);
  const ids = fd.getAll("id").map((v) => uuid(String(v))).filter((v): v is string => !!v);
  const rows: Record<string, unknown>[] = [];
  for (const id of ids) {
    const raw = s(fd.get(`count_${id}`), 20);
    if (!raw) continue;
    const count = parseCount(raw);
    if (count === null) go(BASE, `err=bad_count&bad=${id}`, `#c-${id}`);
    rows.push({ id, count, approximate: on(fd, `approx_${id}`), method: "manual_check" });
  }
  if (rows.length === 0) go(BASE, "err=no_counts");
  const { data, error } = await ctx.supabase.rpc("community_area_record_counts", { p_rows: rows });
  if (error) go(BASE, `err=${communityErrorKey(error.message)}`);
  await ctx.audit("community_area_counts", "social_communities", undefined, { saved: data, ids: rows.map((r) => r.id), admin: ctx.isAdmin });
  go(BASE, `done=${ctx.isAdmin ? "counted_admin" : "counted"}&n=${Number(data) || 0}`);
}
