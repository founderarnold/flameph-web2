"use server";
import { redirect } from "next/navigation";
import { adminContext } from "@/lib/admin/guard";
import { readAutoRow, saveAuto, syncStep, type StepResult } from "@/lib/mapiles-sync-server";
import { copyAllowed, manilaToday, readPartner } from "@/lib/properties";
import { PARTNER_KEY } from "@/lib/properties-server";
import { agentCode } from "@/lib/real-estate-roles";

const BASE = "/admin/real-estate/listings";
const s = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const go = (q: string) => redirect(`${BASE}?${q}`);

/** Turns the automatic posting on (with who at Mapiles allowed it) or off. Off keeps what is already posted. */
export async function switchAuto(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const on = fd.get("switch") === "on", by = s(fd.get("allowed_by"), 120), typed = s(fd.get("agent"), 2000), agent = agentCode(typed);
  const { auto, stamp } = await readAutoRow(ctx.db);
  if (on) {
    if (fd.get("allowed") !== "yes" || by.length < 3) return go("err=mapiles_permission");
    if (typed && !agent) return go("err=agent_code");
    const { data } = await ctx.db.from("settings").select("value").eq("key", PARTNER_KEY).maybeSingle();
    const partner = readPartner(data?.value);
    if (!copyAllowed(partner)) {
      const { error } = await ctx.db.from("settings").upsert({ key: PARTNER_KEY, value: { ...partner, copy_by: by, copy_on: manilaToday() }, is_public: false, updated_at: new Date().toISOString() });
      if (error) return go("err=failed");
    }
  }
  const saved = await saveAuto(ctx.db, { ...auto, on, run: null, ...(on ? { on_by: by, on_date: manilaToday(), agent: agent ?? "" } : {}) }, stamp);
  if (!saved) return go("err=failed");
  await ctx.audit(on ? "mapiles_auto_on" : "mapiles_auto_off", "settings", "mapiles_auto", on ? { allowed_by: by, agent } : {});
  return go(on ? "auto=start" : "done=auto_off");
}

/** The developers whose License to Sell Mapiles confirmed. Their pre-selling homes are posted at the next update, which starts right away. */
export async function saveDevelopers(fd: FormData) {
  const ctx = await adminContext(["super_admin", "admin"]);
  const { auto, stamp } = await readAutoRow(ctx.db);
  const developers = [...new Set(fd.getAll("developer").map((v) => s(v, 120)).filter(Boolean))].slice(0, 500);
  if (developers.length && fd.get("license") !== "yes") return go("err=license_to_sell");
  if (!await saveAuto(ctx.db, { ...auto, developers }, stamp)) return go("err=failed");
  await ctx.audit("mapiles_developers", "settings", "mapiles_auto", { before: auto.developers, after: developers });
  return go("auto=start");
}

/** One short step of the update. The button on the page calls it until `next` is null, and shows how far it is. */
export async function updateStep(runId: string, from: number): Promise<StepResult> {
  const ctx = await adminContext(["super_admin", "admin"]);
  if (!/^[\w-]{8,60}$/.test(runId) || !Number.isInteger(from) || from < 0) return { ok: false, problem: "failed" };
  const r = await syncStep(ctx.db, runId, from, 15_000);
  if (r.ok && r.next === null) await ctx.audit("mapiles_auto_run", "settings", "mapiles_auto", { ...r.sums, total: r.total });
  return r;
}
