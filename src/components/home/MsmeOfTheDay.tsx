import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PUBLIC_BUSINESS_FILTERS } from "@/lib/public-business";
import { mediaUrl } from "@/lib/content";
import { minisiteUrl } from "@/lib/minisites";
import { nextChangeLabel, pickForSlot, slotOf } from "@/lib/msme-of-the-day";

type Biz = { id: string; owner_id: string; name: string; slug: string; sector: string | null; city: string | null; province: string | null; logo_url: string | null; photos: string[] | null; verified: boolean | null };
type Featured = { id: string; name: string; place: string; sector: string | null; logo: string | null; photo: string | null; href: string; minisite: boolean; verified: boolean };

/** How many businesses are featured in each 8-hour turn: one big card, then the rest in a row. */
const PER_TURN = 7;

/**
 * Approved, public business listings with a logo or photo, oldest first (a stable order for the rotation), and this
 * turn's picks. Each opens the member's mini-website when they have a published one, else their directory page.
 */
async function featured(supabase: SupabaseClient, now: number): Promise<Featured[]> {
  let q = supabase.from("businesses").select("id, owner_id, name, slug, sector, city, province, logo_url, photos, verified");
  for (const [k, v] of Object.entries(PUBLIC_BUSINESS_FILTERS)) q = q.eq(k, v);
  const { data, error } = await q.order("created_at", { ascending: true }).order("id").limit(1000);
  if (error || !data) return [];
  const all = data as Biz[];
  const withPicture = all.filter((b) => b.logo_url || b.photos?.length);
  const picks = pickForSlot(withPicture.length >= PER_TURN ? withPicture : all, slotOf(now), PER_TURN);
  if (!picks.length) return [];
  const { data: sites } = await supabase.from("member_minisites").select("owner_id, slug").eq("published", true).in("owner_id", picks.map((b) => b.owner_id));
  const site = new Map(((sites ?? []) as { owner_id: string; slug: string }[]).map((s) => [s.owner_id, s.slug]));
  return picks.map((b) => {
    const slug = site.get(b.owner_id);
    return {
      id: b.id, name: b.name, sector: b.sector, verified: b.verified === true,
      place: [b.city, b.province].filter(Boolean).join(", "),
      logo: mediaUrl(b.logo_url), photo: mediaUrl(b.photos?.[0]),
      href: slug ? minisiteUrl(slug) : `/members/${encodeURIComponent(b.slug)}`, minisite: Boolean(slug),
    };
  });
}

function Picture({ b, big }: { b: Featured; big?: boolean }) {
  const src = b.photo ?? b.logo;
  return (
    <span className={`relative block overflow-hidden bg-gradient-to-br from-primary-soft to-flame-soft ${big ? "aspect-[16/9]" : "aspect-[4/3]"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" loading="lazy" className={`h-full w-full ${b.photo ? "object-cover" : "bg-white object-contain p-4"}`} />
        : <span aria-hidden className="grid h-full place-items-center text-4xl font-extrabold text-primary">{b.name.charAt(0).toUpperCase()}</span>}
      {b.logo && b.photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.logo} alt="" loading="lazy" className={`absolute bottom-2 left-2 rounded-xl border-2 border-white bg-white object-contain shadow ${big ? "h-16 w-16" : "h-11 w-11"}`} />
      )}
    </span>
  );
}

const Go = ({ b, className, children }: { b: Featured; className: string; children: React.ReactNode }) =>
  b.minisite
    ? <a href={b.href} className={className} data-msme={b.id}>{children}</a>
    : <Link href={b.href} prefetch={false} className={className} data-msme={b.id}>{children}</Link>;

/**
 * "Featured FLAME PH MSME of the Day" (owner, 16 Dec 2026): member businesses with their pictures and logos, changing
 * every 8 hours (12 AM, 8 AM, 4 PM Philippine time). Tapping one opens their mini-website or directory page.
 */
export async function MsmeOfTheDay({ supabase }: { supabase: SupabaseClient }) {
  const now = Date.now();
  const list = await featured(supabase, now);
  if (!list.length) return null;
  const [top, ...rest] = list;
  return (
    <section aria-labelledby="home-msme-h" data-home="msme-of-the-day">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="home-msme-h" className="text-lg font-bold">Featured FLAME PH MSME of the Day</h2>
        <Link href="/members" prefetch={false} className="shrink-0 text-sm font-semibold text-primary underline">Directory</Link>
      </div>
      <p className="text-sm text-muted">Support fellow members. {nextChangeLabel(now)}.</p>
      <Go b={top} className="card mt-2 block overflow-hidden hover:border-primary">
        <Picture b={top} big />
        <span className="flex items-center justify-between gap-3 p-3">
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-extrabold leading-snug">
              <span className="truncate">{top.name}</span>
              {top.verified && <span className="shrink-0 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-bold text-ok">Verified</span>}
            </span>
            <span className="block truncate text-sm text-muted">{[top.sector, top.place].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="shrink-0 text-sm font-bold text-primary">{top.minisite ? "Visit website" : "See business"} →</span>
        </span>
      </Go>
      {rest.length > 0 && (
        <ul aria-label="Also featured today" className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:px-0">
          {rest.map((b) => (
            <li key={b.id} className="w-40 shrink-0 snap-start">
              <Go b={b} className="card block h-full overflow-hidden hover:border-primary">
                <Picture b={b} />
                <span className="block p-2.5">
                  <span className="line-clamp-2 block text-sm font-bold leading-snug">{b.name}</span>
                  <span className="block truncate text-xs text-muted">{b.place || b.sector}</span>
                </span>
              </Go>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
