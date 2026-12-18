"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { BRANDS, COVER, KINDS, METRICS, PLATFORM_KEYS, SCOPES, checkUrl, communityErrorKey, parseCount, readFreshness, type AdminCommunity } from "@/lib/communities";

// Admin > Social media communities (Community Reach Phase 1, 0054). Super admins and admins only (owner decision
// 17 Dec 2026). The database checks the role and every rule again; these call it with the admin's own sign-in, write
// the audit log, and clear the "stats" cache so the total is fresh on the next page load (no redeploy needed).

const ADMIN = ["super_admin", "admin"] as const;
const BASE = "/admin/communities";
const s = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const on = (fd: FormData, k: string) => fd.get(k) === "on";
const uuid = (v: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null);
const back = (fd: FormData) => { const v = s(fd.get("back"), 200); return v.startsWith(BASE) ? v : BASE; };
const go = (to: string, q: string, hash = ""): never => {
  revalidatePath(BASE);
  revalidateTag("stats");
  return redirect(`${to}${to.includes("?") ? "&" : "?"}${q}${hash}`);
};
const manilaInput = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(`${v}:00+08:00`).toISOString() : null);

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
async function upload(ctx: Awaited<ReturnType<typeof adminContext>>, bucket: "media" | "private-docs", folder: string, f: FormDataEntryValue | null) {
  if (!(f instanceof File) || f.size === 0) return null;
  if (!IMAGE_TYPES.includes(f.type) || f.size > 4 * 1024 * 1024) throw new Error("upload");
  const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
  const path = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const { error } = await ctx.db.storage.from(bucket).upload(path, f, { contentType: f.type, upsert: false });
  if (error) throw new Error("upload");
  return path;
}

export async function saveCommunity(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const id = uuid(s(fd.get("id"), 40));
  const here = id ? `${BASE}/${id}` : `${BASE}/new`;
  const platform = s(fd.get("platform"), 20);
  const kind = s(fd.get("kind"), 20);
  const metric = s(fd.get("metric"), 20);
  const name = s(fd.get("name"), 120);
  if (!(PLATFORM_KEYS as string[]).includes(platform) || !(kind in KINDS) || !(metric in METRICS)) go(here, "err=bad_input");
  if (name.length < 2) go(here, "err=name");
  if (platform === "other" && s(fd.get("platform_name"), 40).length < 2) go(here, "err=other_name");
  const url = checkUrl(platform, s(fd.get("url"), 500));
  if (!url.ok) go(here, "err=bad_url");
  const brand = s(fd.get("brand"), 20);
  const scope = s(fd.get("scope"), 20);
  let logo: string | null = null, cover: string | null = null;
  try { logo = await upload(ctx, "media", "community-logos", fd.get("logo")); } catch { go(here, "err=upload"); }
  try { cover = await upload(ctx, "media", COVER.folder, fd.get("cover")); } catch { go(here, "err=upload"); }
  const payload: Record<string, unknown> = {
    name, platform, kind, metric, url: url.ok ? url.url : "",
    platform_name: platform === "other" ? s(fd.get("platform_name"), 40) : "",
    account_id: s(fd.get("account_id"), 120), description: s(fd.get("description"), 400),
    brand: brand in BRANDS ? brand : "", category: s(fd.get("category"), 60), scope: scope in SCOPES ? scope : "national",
    region: s(fd.get("region"), 80), province: s(fd.get("province"), 80), city: s(fd.get("city"), 80),
    cta_label: s(fd.get("cta_label"), 24), public_ok: on(fd, "public_ok"), featured: on(fd, "featured"),
    show_home: on(fd, "show_home"), show_impact: on(fd, "show_impact"), in_total: on(fd, "in_total"),
    sort_order: Math.min(9999, Math.max(0, Math.round(Number(s(fd.get("sort_order"), 6)) || 100))),
    admin_note: s(fd.get("admin_note"), 1000),
  };
  if (logo) payload.logo_path = logo;
  else if (on(fd, "remove_logo")) payload.logo_path = "";
  // Phase 6 (0056): the chapter (area) and the cover picture. Only sent by forms that have these boxes.
  if (fd.has("chapter_id")) payload.chapter_id = uuid(s(fd.get("chapter_id"), 40)) ?? "";
  if (cover) payload.cover_path = cover;
  else if (on(fd, "remove_cover")) payload.cover_path = "";
  const { data, error } = await ctx.supabase.rpc("community_save", { p_id: id, p: payload });
  if (error) go(here, `err=${communityErrorKey(error.message)}`);
  await ctx.audit(id ? "community_edit" : "community_add", "social_communities", data as string, { platform, kind, url: payload.url, public_ok: payload.public_ok, in_total: payload.in_total, chapter_id: payload.chapter_id, cover: payload.cover_path });
  go(`${BASE}/${data}`, `done=${id ? "saved" : "added"}`);
}

export async function setCommunityStatus(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const id = uuid(s(fd.get("id"), 40));
  const status = s(fd.get("status"), 10);
  if (!id || !["draft", "active", "archived"].includes(status)) go(back(fd), "err=bad_input");
  const { error } = await ctx.supabase.rpc("community_set_status", { p_id: id, p_status: status });
  if (error) go(back(fd), `err=${communityErrorKey(error.message)}`);
  await ctx.audit(`community_${status === "active" ? "activate" : status === "archived" ? "archive" : "to_draft"}`, "social_communities", id!);
  go(back(fd), `done=${status}`);
}

/** One community's new count, with an optional evidence screenshot (kept private). */
export async function recordCount(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const id = uuid(s(fd.get("id"), 40));
  const here = `${BASE}/${id}`;
  if (!id) go(BASE, "err=bad_input");
  const count = parseCount(s(fd.get("count"), 20));
  if (count === null) go(here, "err=bad_count", "#count");
  let evidence: string | null = null;
  try { evidence = await upload(ctx, "private-docs", `community-evidence/${id}`, fd.get("evidence")); } catch { go(here, "err=upload", "#count"); }
  const method = s(fd.get("method"), 30);
  const { error } = await ctx.supabase.rpc("community_record_counts", { p_rows: [{
    id, count, approximate: on(fd, "approximate"), observed_at: manilaInput(s(fd.get("observed_at"), 20)),
    method: evidence ? "screenshot" : ["manual_check", "platform_insights", "other"].includes(method) ? method : "manual_check",
    evidence_path: evidence, note: s(fd.get("note"), 500),
  }] });
  if (error) go(here, `err=${communityErrorKey(error.message)}`, "#count");
  await ctx.audit("community_count", "social_communities", id!, { count, approximate: on(fd, "approximate"), evidence: !!evidence });
  go(here, "done=counted", "#count");
}

type Ctx = Awaited<ReturnType<typeof adminContext>>;

/** The full community_save payload for an existing community, with "Show on website" (public_ok) changed. */
function rowPayload(c: AdminCommunity, publicOk: boolean): Record<string, unknown> {
  return {
    name: c.name, platform: c.platform, platform_name: c.platform_name ?? "", kind: c.kind, account_id: c.account_id ?? "", url: c.url,
    description: c.description ?? "", brand: c.brand ?? "", category: c.category ?? "", scope: c.scope, region: c.region ?? "",
    province: c.province ?? "", city: c.city ?? "", metric: c.metric, cta_label: c.cta_label ?? "", public_ok: publicOk,
    featured: c.featured, show_home: c.show_home, show_impact: c.show_impact, in_total: c.in_total, sort_order: c.sort_order,
    admin_note: c.admin_note ?? "",
  };
}

/**
 * Turns "Show on website" on or off for these communities. Showing a Draft also makes it Active (a community is public
 * only when it is Active AND approved). Returns an error key, or null. Uses the same database functions as the edit form.
 */
async function setShown(ctx: Ctx, changes: { id: string; show: boolean }[]): Promise<string | null> {
  if (!changes.length) return null;
  const { data, error } = await ctx.supabase.rpc("community_admin_list");
  if (error) return communityErrorKey(error.message);
  const byId = new Map(((data ?? []) as AdminCommunity[]).map((c) => [c.id, c]));
  for (const ch of changes) {
    const c = byId.get(ch.id);
    if (!c) return "not_found";
    if (c.status === "archived") return "archived";
    if (ch.show && c.status === "draft") {
      const r = await ctx.supabase.rpc("community_set_status", { p_id: c.id, p_status: "active" });
      if (r.error) return communityErrorKey(r.error.message);
    }
    if (c.public_ok !== ch.show) {
      const r = await ctx.supabase.rpc("community_save", { p_id: c.id, p: rowPayload(c, ch.show) });
      if (r.error) return communityErrorKey(r.error.message);
    }
  }
  await ctx.audit("community_show_on_website", "social_communities", undefined, { changes });
  return null;
}

/** Overview button: show on the website every Active community that already has a count but isn't approved yet. */
export async function showAllCounted() {
  const ctx = await adminContext([...ADMIN]);
  const { data, error } = await ctx.supabase.rpc("community_admin_list");
  if (error) go(BASE, `err=${communityErrorKey(error.message)}`);
  const ids = ((data ?? []) as AdminCommunity[]).filter((c) => c.status === "active" && c.count != null && !c.public_ok).map((c) => c.id);
  if (!ids.length) go(BASE, "err=nothing_to_show");
  const err = await setShown(ctx, ids.map((id) => ({ id, show: true })));
  if (err) go(BASE, `err=${err}`);
  go(BASE, `done=shown&n=${ids.length}`);
}

/** Quick update: every number typed on the one-screen list, saved together (all or nothing). Blank boxes are skipped. */
export async function recordCounts(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const here = `${BASE}/update`;
  const ids = fd.getAll("id").map((v) => uuid(String(v))).filter((v): v is string => !!v);
  const rows: Record<string, unknown>[] = [];
  const shown: { id: string; show: boolean }[] = [];
  for (const id of ids) {
    const was = fd.get(`was_public_${id}`) === "1";
    if (on(fd, `public_${id}`) !== was) shown.push({ id, show: !was });
    const raw = s(fd.get(`count_${id}`), 20);
    if (!raw) continue;
    const count = parseCount(raw);
    if (count === null) go(here, `err=bad_count&bad=${id}`, `#c-${id}`);
    rows.push({ id, count, approximate: on(fd, `approx_${id}`), method: "manual_check" });
  }
  if (rows.length === 0 && shown.length === 0) go(here, "err=nothing");
  let saved = 0;
  if (rows.length) {
    const { data, error } = await ctx.supabase.rpc("community_record_counts", { p_rows: rows });
    if (error) go(here, `err=${communityErrorKey(error.message)}`);
    saved = Number(data) || 0;
    await ctx.audit("community_counts_bulk", "social_communities", undefined, { saved: data, ids: rows.map((r) => r.id) });
  }
  const err = await setShown(ctx, shown);
  if (err) go(here, `err=${err}&n=${saved}`);
  go(here, `done=counted&n=${saved}&s=${shown.filter((x) => x.show).length}&h=${shown.filter((x) => !x.show).length}`);
}

export async function saveCommunityFreshness(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const next = readFreshness(fd);
  if (!next) redirect("/admin/settings?freshness=bad#community-freshness");
  const { data: before } = await ctx.db.from("settings").select("value").eq("key", "community_reach").maybeSingle();
  const value = { ...((before?.value as Record<string, unknown>) ?? {}), ...next };
  const { error } = await ctx.db.from("settings").upsert({ key: "community_reach", value, is_public: true, updated_at: new Date().toISOString() });
  if (error) redirect("/admin/settings?freshness=failed#community-freshness");
  await ctx.audit("community_freshness_update", "settings", undefined, { before: before?.value ?? null, after: next });
  revalidateTag("stats"); revalidateTag("settings");
  redirect("/admin/settings?freshness=saved#community-freshness");
}

/**
 * Phase 6 (0056): approve or reject counts typed by chapter leaders (Admin > Community counts waiting for approval).
 * Ticked ids, or one id from a row's own button. All or nothing. Approved counts go into the total at once.
 */
export async function reviewCounts(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const here = `${BASE}/review`;
  // The pressed button: "approved" / "rejected" for the ticked rows, or "approved:<id>" / "rejected:<id>" for one row.
  const [decision, one = ""] = s(fd.get("act"), 40).split(":");
  if (decision === "noop") return redirect(here);   // Enter pressed in a reason box: do nothing
  if (decision !== "approved" && decision !== "rejected") go(here, "err=bad_input");
  const ids = (one ? [one] : fd.getAll("pick").map(String)).filter((v) => /^\d{1,18}$/.test(v)).map(Number);
  if (ids.length === 0) go(here, "err=nothing_selected");
  const note = s(fd.get(one ? `note_${one}` : "note"), 300);
  const { data, error } = await ctx.supabase.rpc("community_review_counts", { p_ids: ids, p_decision: decision, p_note: note || null });
  if (error) go(here, `err=${communityErrorKey(error.message)}`);
  await ctx.audit(decision === "approved" ? "community_counts_approve" : "community_counts_reject", "social_community_counts", undefined, { ids, note: note || null });
  go(here, `done=${decision}&n=${Number(data) || 0}`);
}
