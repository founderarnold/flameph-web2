import { REGION_OF } from "@/content/ph-regions";
import { KINDS, METRICS, PLATFORMS, PLATFORM_KEYS, SCOPES, type AreaCommunity } from "@/lib/communities";
import type { ChapterOption } from "../CommunityForm";
import { saveAreaCommunity } from "./actions";

// Chapter leaders: add a community for their chapter, or edit one of their drafts (Phase 6, 0056). Plain form, works
// without JavaScript. Display settings (show on website, featured, order) are for admins only, so they are not here.

const PROVINCES = Object.keys(REGION_OF).sort();
const REGIONS = [...new Set(Object.values(REGION_OF))].sort();
const label = "block text-sm font-semibold";
const input = "input mt-1 w-full";

export function AreaForm({ c, chapters }: { c?: AreaCommunity | null; chapters: ChapterOption[] }) {
  return (
    <form action={saveAreaCommunity} className="space-y-5">
      {c && <input type="hidden" name="id" value={c.id} />}
      <fieldset className="card space-y-3 p-4">
        <legend className="px-1 font-bold">Community information</legend>
        <label className={label}>Chapter
          <select name="chapter_id" required defaultValue={c?.chapter_id ?? (chapters.length === 1 ? chapters[0].id : "")} className={input}>
            {chapters.length !== 1 && <option value="">(choose your chapter)</option>}
            {chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
          </select></label>
        <label className={label}>Community name (as it shows on the platform)
          <input name="name" required minLength={2} maxLength={120} defaultValue={c?.name ?? ""} className={input} /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={label}>Platform
            <select name="platform" required defaultValue={c?.platform ?? "facebook"} className={input}>
              {PLATFORM_KEYS.map((k) => <option key={k} value={k}>{PLATFORMS[k].label}</option>)}
            </select></label>
          <label className={label}>Type
            <select name="kind" required defaultValue={c?.kind ?? "group"} className={input}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className={label}>What is counted
            <select name="metric" required defaultValue={c?.metric ?? "members"} className={input}>
              {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v[0].toUpperCase() + v.slice(1)}</option>)}
            </select>
            <span className="text-xs font-normal text-muted">Groups: members. Pages and accounts: followers. YouTube: subscribers.</span></label>
        </div>
        <label className={label}>Platform name (only for &ldquo;Other platform&rdquo;)
          <input name="platform_name" maxLength={40} defaultValue={c?.platform_name ?? ""} className={input} /></label>
        <label className={label}>Official web address
          <input name="url" type="url" required inputMode="url" maxLength={500} pattern="https://.+" defaultValue={c?.url ?? ""} placeholder="https://www.facebook.com/groups/…" className={`${input} font-mono text-sm`} />
          <span className="text-xs font-normal text-muted">Copy it from the browser bar while on the group or page.</span></label>
        <label className={label}>Platform account or group ID (optional)
          <input name="account_id" maxLength={120} defaultValue={c?.account_id ?? ""} className={input} /></label>
        <label className={label}>Short description (shown on the card)
          <textarea name="description" maxLength={400} rows={2} defaultValue={c?.description ?? ""} className={input} /></label>
        <label className={label}>Category (optional)
          <input name="category" maxLength={60} defaultValue={c?.category ?? ""} placeholder="e.g. Jobs, Food business, Sellers" className={input} /></label>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className={label}>Area covered
            <select name="scope" defaultValue={c?.scope ?? "provincial"} className={input}>
              {Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className={label}>Region<input name="region" list="ar-regions" maxLength={80} defaultValue={c?.region ?? ""} className={input} /></label>
          <label className={label}>Province<input name="province" list="ar-provinces" maxLength={80} defaultValue={c?.province ?? ""} className={input} /></label>
          <label className={label}>City or municipality<input name="city" maxLength={80} defaultValue={c?.city ?? ""} className={input} /></label>
        </div>
        <datalist id="ar-regions">{REGIONS.map((r) => <option key={r} value={r} />)}</datalist>
        <datalist id="ar-provinces">{PROVINCES.map((p) => <option key={p} value={p} />)}</datalist>
      </fieldset>
      <p className="text-sm text-muted">It stays <strong>hidden</strong> (a Draft) until an admin checks it and shows it on the website. A cover picture and logo are added by an admin.</p>
      <button className="btn btn-primary min-h-11">{c ? "Save changes" : "Add community (hidden draft)"}</button>
    </form>
  );
}
