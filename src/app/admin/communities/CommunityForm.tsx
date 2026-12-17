import { REGION_OF } from "@/content/ph-regions";
import { BRANDS, KINDS, METRICS, PLATFORMS, PLATFORM_KEYS, SCOPES, type AdminCommunity } from "@/lib/communities";
import { mediaUrl } from "@/lib/content";
import { CoverInput } from "@/components/community/CoverInput";
import { saveCommunity } from "./actions";

// Add or edit one official community (owner's master prompt, section 13). Plain form: works without JavaScript.
// The database refuses bad or repeated addresses, unknown platforms and the rest, whatever is sent.

const PROVINCES = Object.keys(REGION_OF).sort();
const REGIONS = [...new Set(Object.values(REGION_OF))].sort();

const label = "block text-sm font-semibold";
const input = "input mt-1 w-full";

function Check({ name, children, hint, checked }: { name: string; children: React.ReactNode; hint?: string; checked: boolean }) {
  return (
    <label className="flex min-h-11 items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 h-5 w-5 shrink-0" />
      <span><span className="font-semibold">{children}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
    </label>
  );
}

export type ChapterOption = { id: string; name: string };

export function CommunityForm({ c, chapters = [] }: { c?: AdminCommunity | null; chapters?: ChapterOption[] }) {
  const cover = mediaUrl(c?.cover_path);
  return (
    <form action={saveCommunity} className="space-y-5">
      {c && <input type="hidden" name="id" value={c.id} />}
      <fieldset className="card space-y-3 p-4">
        <legend className="px-1 font-bold">Community information</legend>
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
          <input name="platform_name" maxLength={40} defaultValue={c?.platform_name ?? ""} placeholder="e.g. Kumu" className={input} /></label>
        <label className={label}>Official web address
          <input name="url" type="url" required inputMode="url" maxLength={500} pattern="https://.+" defaultValue={c?.url ?? ""} placeholder="https://www.facebook.com/groups/…" className={`${input} font-mono text-sm`} />
          <span className="text-xs font-normal text-muted">Copy it from the browser bar while on the group or page. Must start with https:// and be on the platform&apos;s own website.</span></label>
        <label className={label}>Platform account or group ID (optional)
          <input name="account_id" maxLength={120} defaultValue={c?.account_id ?? ""} placeholder="e.g. 697544594841363 or @flamephtv" className={input} />
          <span className="text-xs font-normal text-muted">Stops the same account being added twice under another address.</span></label>
        <label className={label}>Short description (shown on the card)
          <textarea name="description" maxLength={400} rows={2} defaultValue={c?.description ?? ""} className={input} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Logo (JPG, PNG or WEBP, under 4 MB)
            <input name="logo" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" /></label>
          {c?.logo_path && <Check name="remove_logo" checked={false} hint="The letter badge shows instead.">Remove the current logo</Check>}
        </div>
        <div className="space-y-2 rounded-xl border border-line p-3">
          <label htmlFor="cover-file" className={label}>Cover picture (optional, shown as a wide strip at the top of the card)</label>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="Current cover" className="aspect-[3/1] w-full max-w-md rounded-xl border border-line object-cover" />
          )}
          <CoverInput />
          {c?.cover_path && <Check name="remove_cover" checked={false} hint="The card goes back to the plain look.">Remove the current cover</Check>}
        </div>
        <label className={label}>Chapter (area) it belongs to
          <select name="chapter_id" defaultValue={c?.chapter_id ?? ""} className={input}>
            <option value="">No chapter (managed by admins only)</option>
            {chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
          </select>
          <span className="text-xs font-normal text-muted">The leaders of this chapter can then enter its counts (an admin approves them) from &ldquo;My area&apos;s communities&rdquo;.</span></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Ecosystem brand or program
            <select name="brand" defaultValue={c?.brand ?? ""} className={input}>
              <option value="">(choose)</option>
              {Object.entries(BRANDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className={label}>Category (optional)
            <input name="category" maxLength={60} defaultValue={c?.category ?? ""} placeholder="e.g. Jobs, Pizza business, OFW, Import" className={input} /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className={label}>Area covered
            <select name="scope" defaultValue={c?.scope ?? "national"} className={input}>
              {Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className={label}>Region<input name="region" list="cr-regions" maxLength={80} defaultValue={c?.region ?? ""} className={input} /></label>
          <label className={label}>Province<input name="province" list="cr-provinces" maxLength={80} defaultValue={c?.province ?? ""} className={input} /></label>
          <label className={label}>City or municipality<input name="city" maxLength={80} defaultValue={c?.city ?? ""} className={input} /></label>
        </div>
        <datalist id="cr-regions">{REGIONS.map((r) => <option key={r} value={r} />)}</datalist>
        <datalist id="cr-provinces">{PROVINCES.map((p) => <option key={p} value={p} />)}</datalist>
      </fieldset>

      <fieldset className="card space-y-2 p-4">
        <legend className="px-1 font-bold">Display settings</legend>
        <p className="text-sm text-muted">A community shows on the public pages (from Phase 2) only when it is <strong>Active</strong> and <strong>Approved for public display</strong>. Use the Active / Archive buttons on its page to change its status.</p>
        <Check name="public_ok" checked={c?.public_ok ?? false} hint="Only official FLAME PH communities with a real, checked address.">Approved for public display</Check>
        <Check name="in_total" checked={c?.in_total ?? true} hint="Untick for a page whose followers mostly overlap a group already counted.">Include in Total FLAME PH Community Reach</Check>
        <Check name="show_home" checked={c?.show_home ?? true}>Show on the homepage</Check>
        <Check name="show_impact" checked={c?.show_impact ?? true}>Show on the Impact page</Check>
        <Check name="featured" checked={c?.featured ?? false} hint="Shown first, with a Featured badge.">Featured community</Check>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Display order (smaller shows first)
            <input name="sort_order" type="number" min={0} max={9999} defaultValue={c?.sort_order ?? 100} className={input} /></label>
          <label className={label}>Main button wording (optional)
            <input name="cta_label" maxLength={24} defaultValue={c?.cta_label ?? ""} placeholder="Blank = Join / Follow / Subscribe" className={input} /></label>
        </div>
      </fieldset>

      <fieldset className="card space-y-2 p-4">
        <legend className="px-1 font-bold">Admin note (never public)</legend>
        <textarea name="admin_note" maxLength={1000} rows={2} defaultValue={c?.admin_note ?? ""} className="input w-full" />
      </fieldset>

      <button className="btn btn-primary min-h-11">{c ? "Save changes" : "Add community (as Draft)"}</button>
    </form>
  );
}
