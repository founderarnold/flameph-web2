import Link from "next/link";
import { Section } from "@/components/ui";
import { ShareButtons } from "@/components/ShareButtons";
import { list, mediaUrl } from "@/lib/content";
import { SOCIALS } from "@/lib/listing";
import { linkHref } from "@/lib/links";
import { getSession } from "@/lib/auth";
import { createAdminClient, createPublicClient } from "@/lib/supabase/server";
import { peso } from "@/lib/growth";
import { InquiryForm } from "@/components/listing/InquiryForm";
import { startBusinessChat } from "@/app/account/team-inbox-actions";
import { TEAM_ERRORS, teamErrorCode } from "@/lib/team-inbox";
import { MSG_ERRORS } from "@/lib/messages";
import { ListingTracker } from "@/components/listing/ListingTracker";
import { saveReview, deleteReview } from "@/app/directory/[slug]/actions";
import { forViewer, FIELD_GROUPS } from "@/lib/privacy";
import { RelationshipActions } from "@/components/people/RelationshipActions";
import { reputation } from "@/lib/records-server";
import { badgeLevel, RECORD_TAGS, type RecordTag } from "@/lib/records";
import { relationship, type Relationship } from "@/lib/people";
import { noteText } from "@/lib/people-rules";
import { publicBusinesses } from "@/lib/directory";
import { isApprovedListing } from "@/lib/directory-feed";
import { builderHref, minisiteUrl } from "@/lib/minisites";

export type B = {
  id: string; owner_id: string; created_at: string; name: string; slug: string; sector: string | null; description: string | null; products: string | null; city: string | null; province: string | null;
  contact_messenger: string | null; contact_viber: string | null; contact_phone: string | null; contact_email: string | null; marketplaceph_url: string | null; photos: string[]; verified: boolean;
  logo_url?: string | null; cover_url?: string | null; hours?: string | null; map_landmark?: string | null;
  subsector?: string | null; chapter_id?: string | null; field_visibility?: unknown;
  facebook_url?: string | null; google_business_url?: string | null; tiktok_url?: string | null; instagram_url?: string | null; shopee_url?: string | null; lazada_url?: string | null; website_url?: string | null;
};

type Product = { id: string; name: string; description: string | null; price: number | null; price_from: boolean; unit: string | null; min_order: string | null; photo_path: string | null; link_url: string | null };
type Review = { id: string; user_id: string; rating: number; body: string | null; reviewer_name: string | null; reviewer_city: string | null; created_at: string };


/**
 * A business profile on flameph.org. Used by /members/[slug] (members and visitors) and the older /directory/[slug].
 * Details the owner made members-only are removed for visitors who are not signed in.
 */
export async function BusinessProfile({ business, review, basePath, note, teamError }: { business: B; review?: string; basePath: "/members" | "/directory"; note?: string; teamError?: string }) {
  const sp = { review };
  const pub = createPublicClient();
  const admin = createAdminClient();
  const { supabase, user } = await getSession();
  const isMember = Boolean(user);
  const b = forViewer(business, isMember || user?.id === business.owner_id) as B & { hidden_groups: string[] };
  // Products, reviews and related listings; each is empty until the 0003 database update is run.
  const [productsRes, reviewsRes, profileRes, all] = await Promise.all([
    // Read with the server key: the visitor rules for products and reviews also check that the owner's account is
    // active, which a visitor can't see, so they came back empty for everyone. Callers only pass a listing that already
    // passed the server-side public check (publicBusinessBySlug + isApprovedListing). Members-only products stay hidden.
    b.hidden_groups.includes("products") ? null : (admin ?? pub)?.from("business_products").select("id,name,description,price,price_from,unit,min_order,photo_path,link_url,sort").eq("business_id", b.id).order("sort").order("created_at").limit(100),
    (admin ?? pub)?.from("business_reviews").select("id,user_id,rating,body,reviewer_name,reviewer_city,created_at").eq("business_id", b.id).eq("hidden", false).order("created_at", { ascending: false }).limit(50),
    user && supabase ? supabase.from("profiles").select("full_name, mobile").eq("id", user.id).single() : null,
    // Related listings: only the same sector, newest 24 (was every public listing on every profile view).
    b.sector ? publicBusinesses<B & { id: string; owner_id: string }>().then((rows) => rows.filter((r) => r.sector === b.sector && isApprovedListing(r as never)).slice(0, 24)) : Promise.resolve([] as B[]),
  ]);
  // Registration numbers the owner chose to show (never the TIN), the chapter, and whether this member follows the owner.
  const [regRes, chapters, rel, sitesRes, rep, ageRes] = await Promise.all([
    (supabase ?? pub)?.rpc("business_registration_view", { bid: b.id }),
    b.chapter_id ? list<{ id: string; name: string; slug: string | null }>({ table: "chapters", select: "id,name,slug" }) : Promise.resolve([]),
    user && supabase && user.id !== business.owner_id ? relationship(supabase, user.id, business.owner_id) : Promise.resolve(null as Relationship | null),
    // The owner's published mini-websites (FlamePH Pages). Empty until database update 0020.
    (supabase ?? pub)?.from("member_minisites").select("slug, name").eq("owner_id", b.owner_id).eq("published", true).order("updated_at", { ascending: false }).limit(3),
    // Reputation from confirmed transaction records (only counted ones, never amounts). Null when the owner keeps switch 2 off.
    supabase ?? pub ? reputation((supabase ?? pub)!, b.owner_id) : Promise.resolve(null),
    // Terms section 11: the flameph.org badge shows after 1 month of account age (checked in the database, 0025).
    (supabase ?? pub)?.rpc("badge_age_ok", { uid: b.owner_id, p_months: 1 }),
  ]);
  // Before database update 0025 the check isn't there yet; then the badge shows as it did before.
  const oldEnough = ageRes?.error ? true : ageRes?.data === true;
  const badge = rep && rep.counted > 0 && oldEnough ? badgeLevel(rep.counted) : null;
  const topTags = rep ? Object.entries(rep.tags).sort((x, y) => y[1] - x[1]).slice(0, 3) : [];
  const minisites = (sitesRes?.data ?? []) as { slug: string; name: string }[];
  const reg = (Array.isArray(regRes?.data) ? regRes.data[0] : null) as Record<string, string | null> | null;
  const regRows = reg ? [["DTI business name no.", reg.dti_bn], ["SEC registration no.", reg.sec_reg], ["CDA registration no.", reg.cda_reg], ["BMBE certificate no.", reg.bmbe_cert], ["Business permit no.", reg.mayors_permit]].filter(([, v]) => v) as [string, string][] : [];
  const chapter = chapters.find((c) => c.id === b.chapter_id);
  const hiddenLabels = FIELD_GROUPS.filter((g) => b.hidden_groups.includes(g.key)).map((g) => g.label.toLowerCase());
  const products = (productsRes?.data ?? []) as Product[];
  const reviews = (reviewsRes?.data ?? []) as Review[];
  const avg = reviews.length ? reviews.reduce((n, x) => n + x.rating, 0) / reviews.length : 0;
  const mine = user ? reviews.find((x) => x.user_id === user.id) : undefined;
  const isOwner = user?.id === b.owner_id;
  const related = all.filter((x) => x.id !== b.id && b.sector && x.sector === b.sector).sort((x) => (x.province === b.province ? -1 : 1)).slice(0, 3);
  const since = new Date(b.created_at).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
  const messenger = b.contact_messenger ? (b.contact_messenger.startsWith("http") ? b.contact_messenger : `https://m.me/${b.contact_messenger}`) : null;
  const viber = b.contact_viber ? `viber://chat?number=${encodeURIComponent(b.contact_viber.replace(/^0/, "+63").replace(/\s/g, ""))}` : null;
  const tel = b.contact_phone ? `tel:${b.contact_phone.replace(/\s/g, "")}` : null;
  const shop = linkHref("marketplaceph_url", b.marketplaceph_url);
  const inquire = "#inquire";
  const photos = b.photos ?? [];
  const cover = mediaUrl(b.cover_url) ?? mediaUrl(photos[0]);
  const logo = mediaUrl(b.logo_url);
  const place = [b.map_landmark, b.city, b.province, "Philippines"].filter(Boolean).join(", ");
  const maps = b.city || b.map_landmark ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : null;
  const socials = SOCIALS.map((x) => ({ ...x, href: linkHref(x.key, b[x.key]) })).filter((x) => x.href);
  const bar = [
    (messenger || viber) && { href: (messenger ?? viber)!, label: "Message", external: Boolean(messenger) },
    tel && { href: tel, label: "Call", external: false },
    { href: inquire, label: "Inquire", external: false },
  ].filter(Boolean) as { href: string; label: string; external: boolean }[];
  return (
    <>
      <ListingTracker bizId={b.id} />
      <section className="border-b border-line bg-bg-warm">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="h-40 w-full object-cover sm:h-56 lg:h-72" />
        )}
        <div className="container-x py-8">
          <div className={`flex flex-wrap items-end gap-4 ${cover && logo ? "-mt-20 sm:-mt-24" : ""}`}>
            {logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={`${b.name} logo`} className="h-24 w-24 rounded-full border-4 border-bg bg-bg object-cover shadow sm:h-28 sm:w-28" />
            )}
            <div className={cover && logo ? "pt-12 sm:pt-16" : ""}>
              <p className="text-sm font-bold uppercase text-flame-strong">{[b.sector ?? "Business", b.subsector].filter(Boolean).join(" · ")}</p>
              <h1 className="mt-1 flex flex-wrap items-center gap-3 text-3xl font-extrabold text-primary sm:text-4xl">
                {b.name}{b.verified && <span className="rounded-full bg-ok-soft px-3 py-1 text-sm font-bold text-ok">✓ Verified</span>}
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 text-lg text-muted">
                <span>{[b.city, b.province].filter(Boolean).join(", ")}</span>
                {reviews.length > 0 && <a href="#reviews" className="text-base font-semibold"><span className="text-gold">★</span> {avg.toFixed(1)} ({reviews.length})</a>}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {messenger && <a data-track href={messenger} target="_blank" rel="noopener" className="btn btn-primary">Messenger</a>}
            {viber && <a data-track href={viber} className="btn btn-primary">Viber</a>}
            {tel && <a data-track href={tel} className="btn btn-outline">Call</a>}
            {b.contact_email && <a data-track href={`mailto:${b.contact_email}`} className="btn btn-outline">Email</a>}
            {/* Team inbox (0071): a chat with the business, answered by its team. Members only; visitors sign in first. */}
            {!isOwner && (user ? (
              <form action={startBusinessChat}>
                <input type="hidden" name="business_id" value={b.id} /><input type="hidden" name="back" value={`${basePath}/${b.slug}`} />
                <button className="btn btn-primary min-h-12">💬 Chat with this business</button>
              </form>
            ) : <Link href={`/login?next=${encodeURIComponent(`${basePath}/${b.slug}`)}`} className="btn btn-primary min-h-12">💬 Chat with this business</Link>)}
            <a href="#inquire" className="btn btn-outline">Send inquiry</a>
            {shop && <a data-track href={shop} target="_blank" rel="noopener" className="btn btn-flame">Shop on MarketplacePH ↗</a>}
            {minisites.map((m, i) => (
              <a key={m.slug} data-track href={minisiteUrl(m.slug)} target="_blank" rel="noopener" className="btn btn-flame">{i === 0 ? "Visit mini-website ↗" : `${m.name} ↗`}</a>
            ))}
          </div>
          {teamError && <p role="alert" className="mt-3 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{TEAM_ERRORS[teamErrorCode(teamError)] ?? MSG_ERRORS[teamError] ?? TEAM_ERRORS.failed}</p>}
          {noteText(note) && <p role="status" className="mt-3 rounded-xl bg-ok-soft p-3 text-sm">{noteText(note)}</p>}
          {user && !isOwner && rel && <div className="mt-3 max-w-sm"><RelationshipActions memberId={b.owner_id} name={b.name} rel={rel} back={`${basePath}/${b.slug}`} /></div>}
          {user && !isOwner && <p className="mt-2"><Link href={`/report?${new URLSearchParams({ type: "listing", id: b.id, back: `${basePath}/${b.slug}` })}`} className="inline-flex min-h-11 items-center text-sm text-muted underline">Report this listing</Link></p>}
          {hiddenLabels.length > 0 && <p className="mt-3 text-sm text-muted">This business shares its {hiddenLabels.join(", ")} with FLAME PH members only. <Link href={`/login?next=${encodeURIComponent(`${basePath}/${b.slug}`)}`} className="font-semibold underline">Log in</Link> or <Link href="/join" className="font-semibold underline">join free</Link> to see them.</p>}
          {isOwner && <p className="mt-4 text-sm"><Link href="/account/business" className="font-bold text-mph underline">Edit your listing</Link> · <Link href="/account/inquiries" className="font-bold text-mph underline">See your inquiries</Link> · <a href={builderHref(minisites.length ? "/dashboard" : "/build")} className="font-bold text-mph underline">{minisites.length ? "Edit your mini-website" : "Make your free mini-website"}</a></p>}
        </div>
      </section>
      <Section>
        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0">
            {b.description && <><h2 className="text-xl font-bold">About</h2><p className="mt-2 whitespace-pre-line">{b.description}</p></>}
            {(products.length > 0 || b.products) && <h2 id="products" className="mt-8 text-xl font-bold">Products & services</h2>}
            {products.length > 0 && (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {products.map((x, i) => (
                  <li key={x.id} className="card flex gap-3 p-3">
                    {x.photo_path ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl(x.photo_path)!} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                    ) : <span aria-hidden className="grid h-20 w-20 shrink-0 place-items-center rounded-lg bg-primary-soft font-display text-2xl font-extrabold text-primary">{x.name.slice(0, 1)}</span>}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold">{x.name}</h3>
                      {x.description && <p className="line-clamp-2 text-sm text-muted">{x.description}</p>}
                      {x.price !== null && <p className="mt-1 font-extrabold">{x.price_from && <span className="text-sm font-semibold text-muted">from </span>}{peso(x.price)}{x.unit && <span className="text-sm font-semibold text-muted"> / {x.unit}</span>}</p>}
                      {x.min_order && <p className="text-xs text-muted">Min. order: {x.min_order}</p>}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a href={`#inquire-${i}`} className="btn btn-outline min-h-9 px-3 py-1 text-sm">Inquire</a>
                        {linkHref("website_url", x.link_url) && <a data-track href={linkHref("website_url", x.link_url)!} target="_blank" rel="noopener" className="btn btn-flame min-h-9 px-3 py-1 text-sm">Order ↗</a>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {b.products && <p className={`whitespace-pre-line ${products.length ? "mt-4 text-muted" : "mt-2"}`}>{b.products}</p>}
            {photos.length > 0 && (
              <>
                <h2 className="mt-8 text-xl font-bold">Photos</h2>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {photos.map((p, i) => (
                    <a key={p} href={mediaUrl(p)!} target="_blank" rel="noopener" className={i === 0 && photos.length > 2 ? "col-span-2 row-span-2" : ""}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={mediaUrl(p)!} alt={`${b.name} photo ${i + 1}`} loading="lazy" className="aspect-square h-full w-full rounded-xl object-cover" />
                    </a>
                  ))}
                </div>
              </>
            )}

            <section id="reviews" className="mt-10 scroll-mt-24">
              <h2 className="text-xl font-bold">Reviews from FLAME PH members</h2>
              {reviews.length > 0 ? (
                <>
                  <p className="mt-1 text-muted"><span className="text-gold">★</span> <b className="text-fg">{avg.toFixed(1)}</b> out of 5 · {reviews.length} review{reviews.length > 1 && "s"}</p>
                  <ul className="mt-3 space-y-3">
                    {reviews.slice(0, 10).map((x) => (
                      <li key={x.id} className="card p-4">
                        <p><span className="text-gold" aria-label={`${x.rating} out of 5`}>{"★".repeat(x.rating)}<span className="text-line">{"★".repeat(5 - x.rating)}</span></span> <span className="text-sm text-muted">· {x.reviewer_name ?? "Member"}{x.reviewer_city && `, ${x.reviewer_city}`} · {new Date(x.created_at).toLocaleDateString("en-PH", { dateStyle: "medium" })}</span></p>
                        {x.body && <p className="mt-1">{x.body}</p>}
                      </li>
                    ))}
                  </ul>
                </>
              ) : <p className="mt-1 text-muted">No reviews yet.</p>}
              {sp.review === "saved" && <p role="status" className="mt-3 rounded-lg bg-ok-soft p-3 font-semibold text-ok">Salamat! Your review is posted.</p>}
              {sp.review === "own" && <p role="alert" className="mt-3 rounded-lg bg-warn-soft p-3 font-semibold text-warn">You can&apos;t review your own business.</p>}
              {sp.review === "error" && <p role="alert" className="mt-3 rounded-lg bg-warn-soft p-3 font-semibold text-warn">Your review wasn&apos;t saved. Please try again.</p>}
              {!isOwner && (user ? (
                <form action={saveReview} className="card mt-4 space-y-3 p-4">
                  <input type="hidden" name="slug" value={b.slug} /><input type="hidden" name="business_id" value={b.id} /><input type="hidden" name="base" value={basePath} />
                  <fieldset>
                    <legend className="label">{mine ? "Update your review" : "Bought from them? Leave a review"}</legend>
                    <div className="flex flex-wrap gap-2">
                      {[5, 4, 3, 2, 1].map((n) => (
                        <label key={n} className="flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border border-line px-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                          <input type="radio" name="rating" value={n} required defaultChecked={mine?.rating === n} className="h-4 w-4" />
                          <span className="text-gold" aria-label={`${n} stars`}>{"★".repeat(n)}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div><label className="label" htmlFor="rv-body">What was it like? (optional)</label><textarea id="rv-body" name="body" rows={3} maxLength={800} defaultValue={mine?.body ?? ""} className="input" /></div>
                  <p className="text-sm text-muted">Shown with your first name and city.</p>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-primary">{mine ? "Update review" : "Post review"}</button>
                    {mine && <button formAction={deleteReview} className="btn btn-ghost">Remove my review</button>}
                  </div>
                </form>
              ) : <p className="mt-3"><Link href={`/login?next=${encodeURIComponent(`${basePath}/${b.slug}`)}`} className="font-bold text-mph underline">Log in</Link> to leave a review.</p>)}
            </section>

            <section id="inquire" className="mt-10 scroll-mt-24">
              <h2 className="text-xl font-bold">Send an inquiry</h2>
              <p className="mt-1 text-muted">Ask about prices, orders, delivery or partnerships.</p>
              <div className="card mt-3 p-4">
                <InquiryForm bizId={b.id} bizName={b.name} products={products.map((x) => x.name)}
                  defaults={{ name: profileRes?.data?.full_name ?? undefined, email: user?.email ?? undefined, mobile: profileRes?.data?.mobile ?? undefined }} />
              </div>
            </section>
          </div>
          <aside className="space-y-4">
            {(b.hours || maps) && (
              <div className="card space-y-3 p-4">
                {b.hours && <div><p className="font-bold">Opening hours</p><p className="mt-1 whitespace-pre-line text-muted">{b.hours}</p></div>}
                {maps && <div><p className="font-bold">Location</p><p className="mt-1 text-muted">{[b.map_landmark, b.city, b.province].filter(Boolean).join(", ")}</p>
                  <a data-track href={maps} target="_blank" rel="noopener" className="btn btn-outline mt-2">{b.map_landmark ? "Get directions" : "See on map"} ↗</a></div>}
              </div>
            )}
            {socials.length > 0 && (
              <div className="card p-4">
                <p className="font-bold">Find us online</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {socials.map((x) => <a data-track key={x.key} href={x.href!} target="_blank" rel="noopener nofollow" className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft">{x.label} ↗</a>)}
                </div>
              </div>
            )}
            {(regRows.length > 0 || chapter) && (
              <div className="card space-y-2 p-4 text-sm">
                {chapter && <p><span className="font-bold">Chapter:</span> {chapter.name}</p>}
                {regRows.length > 0 && <div><p className="font-bold">Registration (as provided by the owner)</p>
                  <dl className="mt-1 space-y-1 text-muted">{regRows.map(([k, v]) => <div key={k}><dt className="inline">{k}: </dt><dd className="inline font-semibold text-fg">{v}</dd></div>)}</dl></div>}
              </div>
            )}
            {rep && (rep.counted > 0 || rep.vetted) && (
              <section className="card space-y-2 p-4 text-sm" aria-labelledby="rep-h">
                <p id="rep-h" className="font-bold">Track record on FLAME PH</p>
                <p><span className="text-2xl font-extrabold">{rep.counted}</span> confirmed {rep.counted === 1 ? "deal" : "deals"} with members{badge ? <> · <strong>{badge}</strong> badge</> : null}</p>
                {rep.rating_avg !== null && <p>Rated <strong>{rep.rating_avg} ★</strong> by {rep.rating_count} {rep.rating_count === 1 ? "member" : "members"}</p>}
                {topTags.length > 0 && <ul className="flex flex-wrap gap-1.5">{topTags.map(([t, n]) => <li key={t} className="rounded-full bg-bg-soft px-2.5 py-1 text-xs font-semibold">{RECORD_TAGS[t as RecordTag] ?? t} · {n}</li>)}</ul>}
                {rep.vetted && <p className="font-semibold text-ok">✓ Business vetted by FLAME PH</p>}
                <p className="text-xs text-muted">Counted only when both members confirmed the deal. FLAME PH records deals; no money passes through FLAME PH.</p>
              </section>
            )}
            <div className="card p-4 text-sm text-muted">
              <p className="font-semibold text-fg">FLAME PH member since {since}</p>
              Listed by a FLAME PH member. {b.verified ? "FLAME PH checked this business's registration documents." : "This listing has not been document-verified yet."} FLAME PH does not guarantee products or transactions.
            </div>
            <ShareButtons path={`${basePath}/${b.slug}`} title={b.name} />
          </aside>
        </div>
        {related.length > 0 && (
          <section className="mt-12 border-t border-line pt-8">
            <h2 className="text-xl font-bold">More {b.sector?.toLowerCase()} businesses</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-3">
              {related.map((x) => (
                <li key={x.id}><Link href={`${basePath}/${x.slug}`} className="card block p-4 hover:border-primary"><p className="font-bold">{x.name}</p><p className="text-sm text-muted">{[x.city, x.province].filter(Boolean).join(", ")}</p></Link></li>
              ))}
            </ul>
          </section>
        )}
      </Section>
      {bar.length > 0 && (
        <>
          <div aria-hidden className="h-16 lg:hidden" />
          <nav aria-label={`Contact ${b.name}`} className="fixed inset-x-0 bottom-[var(--bottom-bar)] z-30 border-t border-line bg-bg/95 px-3 py-2 backdrop-blur lg:hidden">
            <div className={`grid gap-2 ${bar.length === 3 ? "grid-cols-3" : bar.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
              {bar.map((x, i) => (
                <a key={x.label} {...(x.label === "Inquire" ? {} : { "data-track": true })} href={x.href} {...(x.external ? { target: "_blank", rel: "noopener" } : {})} className={`btn min-h-11 ${i === 0 ? "btn-primary" : "btn-outline"}`}>{x.label}</a>
              ))}
            </div>
          </nav>
        </>
      )}
    </>
  );
}
