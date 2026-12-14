"use client";
import { useMemo, useState } from "react";
import { CampaignCard } from "@/components/sponsors/CampaignCard";
import {
  CAMPAIGN_KINDS, CAMPAIGN_PLACEMENTS, usesArea, CTA_SUGGESTIONS, LIMITS, SOURCE_KINDS, offerWindow, sponsorPlacements,
  type BuilderBusiness, type BuilderPackage, type BuilderSponsorship, type CampaignKind,
} from "@/lib/campaigns";

// Campaign builder form with a live preview (Workshop Pilot Phase 6). Everything here is a choice from the member's
// own PUBLIC listing: the listing, a published mini-website or a product; a picture already on the listing; a link
// to one of the business's own public pages. The owner only types the short offer words. The database checks it all
// again when saving, when the FLAME PH team approves, and every time the card is shown.

export type BuilderImage = BuilderBusiness["images"][number] & { url: string | null };
export type BuilderBiz = Omit<BuilderBusiness, "images"> & { images: BuilderImage[] };
export type AreaOpt = { value: string; label: string; group: string };
export type BuilderInitial = {
  campaign_id?: string; request_key: string; kind: CampaignKind; business_id: string; application_id: string; package: string;
  source: string; image_path: string; image_alt: string; headline: string; body: string; cta: string; destination_url: string;
  starts: string; ends: string; placements: string[]; areas: string[]; category: string;
};

const count = (v: string, max: number) => <span className="text-xs text-muted" aria-hidden>{v.length}/{max}</span>;
const ymdLabel = (v: string | null) => (v ? new Date(`${v}T00:00:00+08:00`).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" }) : null);

export function CampaignBuilder({ action, businesses, sponsorships, packages, areaOptions, industries, initial, locked }: {
  action: (fd: FormData) => void | Promise<void>; businesses: BuilderBiz[]; sponsorships: BuilderSponsorship[]; packages: BuilderPackage[];
  areaOptions: AreaOpt[]; industries: string[]; initial: BuilderInitial; locked: boolean;
}) {
  const [kind] = useState<CampaignKind>(initial.kind);
  const [appId, setAppId] = useState(initial.application_id);
  const sponsorship = sponsorships.find((s) => s.application_id === appId);
  const [bizId, setBizId] = useState(kind === "workshop_sponsor" ? sponsorship?.business_id ?? initial.business_id : initial.business_id);
  const biz = businesses.find((b) => b.id === bizId) ?? null;
  const paidPackages = packages.filter((p) => p.kind === "paid_ad");
  const [pkgKey, setPkgKey] = useState(initial.package || paidPackages[0]?.key || "");
  const pkg = kind === "workshop_sponsor" ? packages.find((p) => p.key === sponsorship?.package) : packages.find((p) => p.key === pkgKey);
  const [source, setSource] = useState(initial.source || "listing:");
  const [image, setImage] = useState(initial.image_path);
  const [alt, setAlt] = useState(initial.image_alt);
  const [headline, setHeadline] = useState(initial.headline);
  const [body, setBody] = useState(initial.body);
  const [cta, setCta] = useState(initial.cta || "Learn more");
  const [dest, setDest] = useState(initial.destination_url);
  const [starts, setStarts] = useState(initial.starts);
  const [ends, setEnds] = useState(initial.ends);
  const [places, setPlaces] = useState<string[]>(initial.placements);
  const [areas, setAreas] = useState<string[]>(initial.areas);
  const [pickArea, setPickArea] = useState("");
  const [category, setCategory] = useState(initial.category);

  const allowed = useMemo(() => kind === "workshop_sponsor"
    ? (sponsorship ? sponsorPlacements(sponsorship, pkg) : [])
    : (pkg?.placements ?? []).filter((p) => !CAMPAIGN_PLACEMENTS[p]?.sponsorOnly), [kind, sponsorship, pkg]);
  const chosen = places.filter((p) => allowed.includes(p));
  const win = sponsorship ? offerWindow(sponsorship, chosen) : { starts: null, ends: null };
  const src = biz?.sources.find((s) => `${s.kind}:${s.ref ?? ""}` === source) ?? biz?.sources[0];
  const img = biz?.images.find((i) => i.path === image) ?? null;
  const areaNeeded = chosen.some((p) => usesArea(p));
  const maxAreas = pkg?.max_areas ?? 3;

  // A new source suggests its own page as the link (the owner can still choose another of their public pages).
  function chooseSource(v: string) {
    setSource(v);
    const [k, ref] = v.split(":");
    const want = k === "minisite" ? `minisite:${ref}` : k === "product" ? `product:${ref}` : "listing";
    const d = biz?.destinations.find((x) => x.key === want) ?? (k === "product" ? biz?.destinations.find((x) => x.key === "listing_products") : null);
    if (d) setDest(d.url);
  }
  function chooseBusiness(id: string) {
    setBizId(id);
    const b = businesses.find((x) => x.id === id);
    setSource("listing:"); setImage(b?.images[0]?.path ?? ""); setDest(b?.destinations[0]?.url ?? "");
  }
  const toggle = (p: string) => setPlaces((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const card = {
    label: CAMPAIGN_KINDS[kind].label, headline: headline || "Your headline", body: body || null, cta: cta || "Learn more", destination_url: dest || "https://www.flameph.org",
    image_path: image || null, image_alt: alt || null, business_name: biz?.name ?? "Your business", business_category: src?.category ?? biz?.sector ?? null,
    business_city: biz?.city ?? null, business_province: biz?.province ?? null, source_title: src?.title ?? null,
  };

  if (businesses.length === 0) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <form action={action} className="min-w-0 space-y-5">
        <input type="hidden" name="request_key" value={initial.request_key} />
        {initial.campaign_id && <input type="hidden" name="campaign_id" value={initial.campaign_id} />}
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="business_id" value={bizId} />
        {areas.map((a) => <input key={a} type="hidden" name="area" value={a} />)}

        <fieldset className="card space-y-3 p-5">
          <legend className="px-1 text-lg font-extrabold">1. What the card is about</legend>
          {kind === "workshop_sponsor" ? (
            <label className="block">
              <span className="font-semibold">Your confirmed sponsorship</span>
              <select name="application_id" value={appId} disabled={locked} onChange={(e) => { setAppId(e.target.value); const s = sponsorships.find((x) => x.application_id === e.target.value); if (s) chooseBusiness(s.business_id); }} className="input mt-1 w-full">
                {sponsorships.map((s) => <option key={s.application_id} value={s.application_id}>{(businesses.find((b) => b.id === s.business_id)?.name ?? "Business")} · {s.event_title ?? "Area sponsor"} · {pkgLabel(packages, s.package)}</option>)}
              </select>
              {locked && <input type="hidden" name="application_id" value={appId} />}
            </label>
          ) : (
            <label className="block">
              <span className="font-semibold">Business</span>
              <select value={bizId} disabled={locked} onChange={(e) => chooseBusiness(e.target.value)} className="input mt-1 w-full">
                {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          )}
          {biz && (
            <label className="block">
              <span className="font-semibold">Show</span>
              <select name="source" value={source} onChange={(e) => chooseSource(e.target.value)} className="input mt-1 w-full">
                {biz.sources.map((s) => <option key={`${s.kind}:${s.ref ?? ""}`} value={`${s.kind}:${s.ref ?? ""}`}>{SOURCE_KINDS[s.kind]}: {s.title}</option>)}
              </select>
              <span className="mt-1 block text-sm text-muted">Name, category and place come from your directory listing. Only published mini-websites and public products are listed. Nothing is copied: if you unpublish it, the card stops showing.</span>
            </label>
          )}
        </fieldset>

        <fieldset className="card space-y-3 p-5">
          <legend className="px-1 text-lg font-extrabold">2. Picture</legend>
          {biz && biz.images.length > 0 ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Choose a picture from your listing">
              {biz.images.map((i) => (
                <label key={i.key} className={`cursor-pointer overflow-hidden rounded-xl border-2 ${image === i.path ? "border-flame" : "border-transparent"}`}>
                  <input type="radio" name="image_path" value={i.path} checked={image === i.path} onChange={() => setImage(i.path)} className="sr-only" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {i.url ? <img src={i.url} alt="" className="aspect-square w-full object-cover" /> : <span className="block aspect-square bg-bg-soft" />}
                  <span className="block truncate px-1 py-0.5 text-xs">{i.label}</span>
                </label>
              ))}
              <label className={`grid cursor-pointer place-items-center rounded-xl border-2 p-2 text-center text-sm ${!image ? "border-flame" : "border-transparent bg-bg-soft"}`}>
                <input type="radio" name="image_path" value="" checked={!image} onChange={() => setImage("")} className="sr-only" />No picture
              </label>
            </div>
          ) : <p className="text-sm text-muted">Your listing has no public pictures yet. Add a logo or photos to your listing to use one here.</p>}
          <label className="block">
            <span className="font-semibold">Describe the picture for people who cannot see it</span> {count(alt, LIMITS.alt[1])}
            <input name="image_alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={LIMITS.alt[1]} placeholder="A glass of iced cold brew on a wooden table" className="input mt-1 w-full" />
          </label>
        </fieldset>

        <fieldset className="card space-y-3 p-5">
          <legend className="px-1 text-lg font-extrabold">3. Your short offer</legend>
          <label className="block"><span className="font-semibold">Headline</span> {count(headline, LIMITS.headline[1])}
            <input name="headline" required minLength={LIMITS.headline[0]} maxLength={LIMITS.headline[1]} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Try our cold brew at Booth 3" className="input mt-1 w-full" /></label>
          <label className="block"><span className="font-semibold">Short text (optional)</span> {count(body, LIMITS.body[1])}
            <textarea name="body" rows={2} maxLength={LIMITS.body[1]} value={body} onChange={(e) => setBody(e.target.value)} className="input mt-1 w-full" /></label>
          <label className="block"><span className="font-semibold">Button words</span> {count(cta, LIMITS.cta[1])}
            <input name="cta" required minLength={LIMITS.cta[0]} maxLength={LIMITS.cta[1]} list="cta-ideas" value={cta} onChange={(e) => setCta(e.target.value)} className="input mt-1 w-full" />
            <datalist id="cta-ideas">{CTA_SUGGESTIONS.map((c) => <option key={c} value={c} />)}</datalist></label>
          {biz && (
            <label className="block"><span className="font-semibold">The button opens</span>
              <select name="destination_url" required value={dest} onChange={(e) => setDest(e.target.value)} className="input mt-1 w-full">
                {biz.destinations.map((d) => <option key={d.key} value={d.url}>{d.label}: {d.url.replace(/^https:\/\//, "")}</option>)}
              </select>
              <span className="mt-1 block text-sm text-muted">Only your business&apos;s own public pages: your listing, published mini-websites, product links and the shop and social links on your listing.</span></label>
          )}
        </fieldset>

        <fieldset className="card space-y-3 p-5">
          <legend className="px-1 text-lg font-extrabold">4. Where and when</legend>
          {kind === "paid_ad" && (
            <label className="block"><span className="font-semibold">Package you are asking for</span>
              <select name="package" value={pkgKey} onChange={(e) => setPkgKey(e.target.value)} className="input mt-1 w-full">
                {paidPackages.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <span className="mt-1 block text-sm text-muted">The FLAME PH team confirms the package and its price with you before approval. No payment is made on this website.</span></label>
          )}
          {kind === "workshop_sponsor" && sponsorship && (
            <p className="rounded-xl bg-bg-soft p-3 text-sm">Package: <strong>{pkgLabel(packages, sponsorship.package)}</strong>. Only the FLAMEPH.org places named in the offer you accepted are listed{sponsorship.event_title ? <>, for <strong>{sponsorship.event_title}</strong></> : ""}.</p>
          )}
          {allowed.length === 0 ? <p className="text-sm text-muted">No FLAMEPH.org places are included yet. Ask your coordinator to name them in your offer.</p> : (
            <div className="space-y-2" role="group" aria-label="Places">
              {allowed.map((p) => (
                <label key={p} className="flex items-start gap-3"><input type="checkbox" name="placement" value={p} checked={places.includes(p)} onChange={() => toggle(p)} className="mt-1 h-5 w-5" />
                  <span>{CAMPAIGN_PLACEMENTS[p].label}{CAMPAIGN_PLACEMENTS[p].needsEvent && sponsorship?.event_title ? ` (${sponsorship.event_title})` : ""}</span></label>
              ))}
            </div>
          )}
          {areaNeeded && (
            <div className="space-y-2">
              <p className="font-semibold">Cities or provinces (up to {maxAreas}). Leave empty to show wherever the place appears.{chosen.includes("home_sponsor_spotlight") ? " The homepage is for the whole site, so it ignores these." : ""}</p>
              <ul className="flex flex-wrap gap-2">{areas.map((a) => (
                <li key={a} className="chip">{areaOptions.find((o) => o.value === a)?.label ?? a}
                  <button type="button" onClick={() => setAreas(areas.filter((x) => x !== a))} className="ml-1 font-bold" aria-label={`Remove ${areaOptions.find((o) => o.value === a)?.label ?? a}`}>×</button></li>
              ))}</ul>
              {areas.length < maxAreas && (
                <div className="flex flex-wrap gap-2">
                  <select value={pickArea} onChange={(e) => setPickArea(e.target.value)} className="input min-w-0 flex-1" aria-label="Add a city or province">
                    <option value="">Choose a city or province…</option>
                    {["Whole region", "Whole province", "City or municipality"].map((g) => (
                      <optgroup key={g} label={g}>{areaOptions.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
                    ))}
                  </select>
                  <button type="button" className="btn btn-outline btn-sm" disabled={!pickArea || areas.includes(pickArea)} onClick={() => { setAreas([...areas, pickArea]); setPickArea(""); }}>Add</button>
                </div>
              )}
              <label className="block"><span className="font-semibold">Only on pages for this industry (optional)</span>
                <select name="category" value={category} onChange={(e) => setCategory(e.target.value)} className="input mt-1 w-full">
                  <option value="">Any industry</option>{industries.map((i) => <option key={i} value={i}>{i}</option>)}
                </select></label>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="font-semibold">Start date (optional)</span>
              <input type="date" name="starts" value={starts} onChange={(e) => setStarts(e.target.value)} className="input mt-1 w-full" /></label>
            <label className="block"><span className="font-semibold">End date{kind === "workshop_sponsor" && win.ends ? "" : " (optional)"}</span>
              <input type="date" name="ends" value={ends} onChange={(e) => setEnds(e.target.value)} min={starts || undefined} className="input mt-1 w-full" /></label>
          </div>
          {(win.starts || win.ends) && <p className="text-sm text-muted">Your offer allows these places {win.starts ? `from ${ymdLabel(win.starts)}` : ""}{win.ends ? ` until ${ymdLabel(win.ends)}` : ""}. Choose dates inside that window.</p>}
        </fieldset>

        <div className="flex flex-wrap gap-2">
          <button name="intent" value="save" className="btn btn-outline">Save draft</button>
          <button name="intent" value="submit" className="btn btn-primary">Save and send for review</button>
        </div>
        <p className="text-sm text-muted">The FLAME PH team approves every card before it shows. Changing an approved card sends it back for review.</p>
      </form>

      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start" aria-label="Preview">
        <h2 className="mb-2 text-lg font-extrabold">Preview</h2>
        <div className="max-w-sm"><CampaignCard card={card} imageSrc={img?.url ?? null} preview /></div>
        <p className="mt-2 text-sm text-muted">This is how the card looks to visitors. {kind === "paid_ad" ? "It is always labelled Advertisement." : "It is labelled Workshop Sponsor."}</p>
      </aside>
    </div>
  );
}

const pkgLabel = (packages: BuilderPackage[], key: string) => packages.find((p) => p.key === key)?.label ?? key;
