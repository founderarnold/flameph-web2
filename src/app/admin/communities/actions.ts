"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { BRANDS, KINDS, METRICS, PLATFORM_KEYS, SCOPES, checkUrl, communityErrorKey, parseCount } from "@/lib/communities";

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
  let logo: string | null = null;
  try { logo = await upload(ctx, "media", "community-logos", fd.get("logo")); } catch { go(here, "err=upload"); }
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
  const { data, error } = await ctx.supabase.rpc("community_save", { p_id: id, p: payload });
  if (error) go(here, `err=${communityErrorKey(error.message)}`);
  await ctx.audit(id ? "community_edit" : "community_add", "social_communities", data as string, { platform, kind, url: payload.url, public_ok: payload.public_ok, in_total: payload.in_total });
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

/** Quick update: every number typed on the one-screen list, saved together (all or nothing). Blank boxes are skipped. */
export async function recordCounts(fd: FormData) {
  const ctx = await adminContext([...ADMIN]);
  const here = `${BASE}/update`;
  const ids = fd.getAll("id").map((v) => uuid(String(v))).filter((v): v is string => !!v);
  const rows: Record<string, unknown>[] = [];
  for (const id of ids) {
    const raw = s(fd.get(`count_${id}`), 20);
    if (!raw) continue;
    const count = parseCount(raw);
    if (count === null) go(here, `err=bad_count&bad=${id}`, `#c-${id}`);
    rows.push({ id, count, approximate: on(fd, `approx_${id}`), method: "manual_check" });
  }
  if (rows.length === 0) go(here, "err=nothing");
  const { data, error } = await ctx.supabase.rpc("community_record_counts", { p_rows: rows });
  if (error) go(here, `err=${communityErrorKey(error.message)}`);
  await ctx.audit("community_counts_bulk", "social_communities", undefined, { saved: data, ids: rows.map((r) => r.id) });
  go(here, `done=counted&n=${Number(data) || 0}`);
}
