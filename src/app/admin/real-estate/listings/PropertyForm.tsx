import { ProvinceCityPicker } from "@/components/ProvinceCityPicker";
import { PropertyPhotosInput } from "@/components/real-estate/PropertyPhotosInput";
import { mediaUrl } from "@/lib/content";
import { PROPERTY_TYPES } from "@/lib/forms";
import { FACT_MAX, OFFERS, PHOTOS_MAX, PROPERTY_FACTS, manilaToday, type Property } from "@/lib/properties";
import { saveProperty } from "./actions";

const label = "label block";
const input = "input mt-1 min-h-11 w-full text-base";
const group = "card space-y-4 p-4 sm:p-5";

/** Add or change one property. Saving never puts it on the website; that is its own button on the property's page. */
export function PropertyForm({ p }: { p?: (Property & { admin_note: string | null }) | null }) {
  const today = manilaToday();
  const photos = p?.photos ?? [];
  return (
    <form action={saveProperty} className="space-y-5" data-property-form>
      {p && <input type="hidden" name="id" value={p.id} />}
      <fieldset className={group}>
        <legend className="px-1 text-lg font-bold">The property</legend>
        <label className={label}>Title<input name="title" required minLength={5} maxLength={120} defaultValue={p?.title} placeholder="Corner shop space beside the public market" className={input} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Kind of property<select name="property_type" required defaultValue={p?.property_type ?? ""} className={input}><option value="" disabled>Choose one</option>{PROPERTY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className={label}>For lease or for sale<select name="offer" required defaultValue={p?.offer ?? ""} className={input}><option value="" disabled>Choose one</option>{Object.entries(OFFERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className={label}>Price in pesos (per month if for lease)<input name="price" inputMode="decimal" maxLength={20} defaultValue={p?.price ?? ""} placeholder="25000" className={input} /><span className="mt-1 block text-sm font-normal text-muted">Leave empty to show &ldquo;Ask for the price&rdquo;.</span></label>
          <label className={label}>Date of that price<input name="price_on" type="date" max={today} defaultValue={p?.price_on ?? ""} className={input} /></label>
          <label className={label}>Floor area in sqm<input name="floor_sqm" inputMode="decimal" maxLength={20} defaultValue={p?.floor_sqm ?? ""} className={input} /></label>
          <label className={label}>Lot area in sqm<input name="lot_sqm" inputMode="decimal" maxLength={20} defaultValue={p?.lot_sqm ?? ""} className={input} /></label>
        </div>
        <ProvinceCityPicker province={p?.province} city={p?.city} idPrefix="property" />
        <label className={label}>Barangay or nearby landmark (optional)<input name="area" maxLength={120} defaultValue={p?.area ?? ""} className={input} /><span className="mt-1 block text-sm font-normal text-muted">Do not write the exact house or lot number. Give that in chat.</span></label>
        <label className={label}>Description<textarea name="description" rows={5} maxLength={4000} defaultValue={p?.description} className={input} /></label>
      </fieldset>

      <fieldset className={group}>
        <legend className="px-1 text-lg font-bold">What a small business needs to know</legend>
        <p className="text-sm text-muted">Fill in what you know. Empty ones are not shown.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {PROPERTY_FACTS.map((f) => <label key={f.key} className={label}>{f.label}<input name={`fact_${f.key}`} maxLength={FACT_MAX} defaultValue={p?.facts?.[f.key] ?? ""} placeholder={f.example} className={input} /></label>)}
        </div>
      </fieldset>

      <fieldset className={group}>
        <legend className="px-1 text-lg font-bold">Photos</legend>
        {photos.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.map((path, i) => (
              <li key={path} className="rounded-xl border border-line p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(path)!} alt={`Photo ${i + 1}`} className="aspect-[4/3] w-full rounded-lg object-cover" />
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="first_photo" value={path} defaultChecked={i === 0} className="h-5 w-5" /> Show first</label>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="remove_photo" value={path} className="h-5 w-5" /> Remove</label>
              </li>
            ))}
          </ul>
        )}
        {photos.length < PHOTOS_MAX ? <PropertyPhotosInput room={PHOTOS_MAX - photos.length} /> : <p className="text-sm text-muted">This property has {PHOTOS_MAX} photos, the most it can have. Remove some to add others.</p>}
      </fieldset>

      <fieldset className={group}>
        <legend className="px-1 text-lg font-bold">For the office</legend>
        <label className={label}>Mapiles agent this property comes from<input name="source_ref" maxLength={2000} defaultValue={p?.facts?.source_ref ?? ""} placeholder="https://mapiles.ai/?ref=12345678" className={input} /><span className="mt-1 block text-sm font-normal text-muted">Paste the agent&apos;s mapiles.ai affiliate link, or type its number. The property page and every freelancer&apos;s link show it.</span></label>
        <label className={label}>Date Mapiles last checked this property<input name="checked_on" type="date" max={today} defaultValue={p?.checked_on ?? ""} className={input} /></label>
        <label className={label}>Office note (never shown on the website)<textarea name="admin_note" rows={2} maxLength={1000} defaultValue={p?.admin_note ?? ""} className={input} /></label>
      </fieldset>
      <button className="btn btn-primary min-h-12 w-full sm:w-auto">{p ? "Save changes" : "Save as draft"}</button>
    </form>
  );
}
