import Link from "next/link";
import { BackToList } from "./BackToList";
import { Notice } from "@/components/ui";
import { FollowButton } from "@/components/shell/FollowButton";
import { MoreOptions } from "@/components/people/RelationshipActions";
import { FriendButton, DeleteRequest } from "@/components/people/PersonTile";
import { MutualFaces, PersonPhoto } from "@/components/people/PersonPhoto";
import { ShareButton } from "@/components/feed/ShareButton";
import type { BusinessCardData, Mutual } from "@/lib/business-card";
import type { Relationship } from "@/lib/people";
import type { Reputation } from "@/lib/records";
import { badgeLevel } from "@/lib/records";
import { pointLevel } from "@/lib/ecosystem-points";
import { gemSvg } from "@/lib/gem";
import { MEMBER_TYPES, MEMBER_TYPE_TAGS, isMemberType } from "@/lib/investor";
import { minisiteUrl, builderHref } from "@/lib/minisites";
import { TIER_WORDS, connectionLabel, countLabel, mutualLabel } from "@/lib/people-ui";
import { startConversation } from "@/app/account/message-actions";
import { removeFriend } from "@/app/account/people-actions";
import { PhotoChanger } from "@/components/people/PhotoChanger";
import { MinisiteThumb } from "@/components/people/MinisiteThumb";
import { DigitalIdPanel } from "@/components/id/DigitalIdPanel";

const btn = "btn min-h-11 px-4 text-sm font-semibold";
const KIND_WORDS: Record<string, string> = { update: "Update", question: "Question", offer: "Offer", request: "Looking for", fulfillment: "Fulfillment", investor: "Investor post" };
const STAGE_WORDS: Record<string, string> = { discover: "Exploring a business idea", start: "Starting a business", build: "Building the business", grow: "Growing the business", scale: "Scaling up" };

function Box({ id, title, children, className = "" }: { id: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={`${id}-h`} className={`card space-y-3 p-4 ${className}`}>
      <h2 id={`${id}-h`} className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Fact({ icon, children }: { icon: string; children: React.ReactNode }) {
  return <li className="flex items-start gap-2.5"><span aria-hidden className="w-5 shrink-0 text-center">{icon}</span><span className="min-w-0">{children}</span></li>;
}

export type CardPost = { id: string; kind: string; body: string; created_at: string };

/** The business card itself (kept apart from the data loading so it can be checked with sample data). */
export function BusinessCardView({ card, mine, rel, rep, oldEnough, mutual: m, posts, groups, here, note }: {
  card: BusinessCardData; mine: boolean; rel: Relationship | null; rep: Reputation | null; oldEnough: boolean; mutual: Mutual | null;
  posts: CardPost[]; groups: { name: string; slug: string }[]; here: string; note: string | null;
}) {
  const id = card.id;
  const level = pointLevel(card.points_earned);
  const trust = rep && rep.counted > 0 && oldEnough ? badgeLevel(rep.counted) : null;
  const endorsements = rep ? Object.entries(rep.tags).sort((a, b) => b[1] - a[1]).slice(0, 4) : [];
  const type = isMemberType(card.member_type) ? card.member_type : null;
  const biz = card.business;
  const place = [card.city, card.province].filter(Boolean).join(", ");
  const since = card.member_since ? new Date(card.member_since).toLocaleDateString("en-PH", { month: "long", year: "numeric" }) : null;
  const conn = rel ? connectionLabel({ friend: rel.friend, following: rel.following, followsYou: card.follows_you }) : null;
  const tile = { id, name: card.name, photo: card.photo, friend: rel?.friend ?? "none" } as const;
  const tier = card.tier ? TIER_WORDS[card.tier] : null;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <BackToList />
      {note && <div role="status"><Notice tone="ok">{note}</Notice></div>}
      {mine && (
        <p className="rounded-xl bg-primary-soft p-3 text-sm text-primary">
          <strong>This is your business card.</strong> Members see it when they press your photo or name. Keep it fresh:{" "}
          <Link href="/account/profile" className="font-semibold underline">photo and profile</Link> ·{" "}
          <Link href="/account/business" className="font-semibold underline">business listing</Link> ·{" "}
          <a href={builderHref()} className="font-semibold underline">mini-website</a>
        </p>
      )}

      {/* Header, like a profile on Facebook: cover, round photo, name, Friends and followers kept apart, then the buttons. */}
      <section aria-labelledby="card-name" className="card overflow-hidden p-0">
        <div className="relative h-32 bg-gradient-to-r from-[#003289] via-[#00246b] to-[#c63d0c] sm:h-52">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {card.cover && <img src={card.cover} alt="" className="h-full w-full object-cover" fetchPriority="high" />}
          {mine && card.full && <PhotoChanger kind="cover" userId={id} has={Boolean(card.cover)} className="absolute bottom-2 right-2" />}
        </div>
        <div className="px-4 pb-4 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <span className="relative -mt-14 w-fit shrink-0 sm:-mt-16">
              <span className="block rounded-full border-4 border-[var(--bg,#fff)] bg-[var(--bg,#fff)]"><PersonPhoto name={card.name} src={card.photo} size={128} /></span>
              {mine && <PhotoChanger kind="avatar" userId={id} has={card.own_photo} compact className="absolute bottom-1 right-0" />}
            </span>
            <div className="min-w-0 flex-1 sm:pt-3">
              <h1 id="card-name" className="flex flex-wrap items-center gap-2 text-2xl font-extrabold leading-tight sm:text-3xl">
                {card.name}
                {biz?.verified && <span className="rounded-full bg-ok-soft px-2.5 py-0.5 text-sm font-bold text-ok" title="FLAME PH checked their DTI, SEC or BMBE documents">✓ Verified</span>}
              </h1>
              <p className="mt-1 text-sm text-muted">
                <span className="font-semibold text-fg">{countLabel(card.friends, "friend")}</span> · {countLabel(card.followers, "follower")} · {card.following.toLocaleString("en-PH")} following
              </p>
              {m && m.count > 0 && <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><MutualFaces faces={m.faces} />{mutualLabel(m.count)}</p>}
              {card.headline && <p className="mt-1 font-semibold">{card.headline}</p>}
              {conn && <p className="mt-1 text-sm font-semibold text-primary">{conn}</p>}
            </div>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {type && <li><span className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold text-primary" title={MEMBER_TYPES[type].label}>{MEMBER_TYPE_TAGS[type].tag}</span></li>}
            {biz && <li className="font-semibold">🏪 {biz.name}{biz.sector ? <span className="font-normal text-muted"> · {biz.subsector || biz.sector}</span> : null}</li>}
            {place && <li className="text-muted">📍 {place}</li>}
            {card.chapter && <li className="text-muted">🤝 {card.chapter.name} chapter</li>}
            {card.id_website && <li><a href={card.id_website} target="_blank" rel="noopener nofollow" className="font-semibold text-primary underline">🌐 {card.id_website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}</a></li>}
            {card.id_facebook && <li><a href={card.id_facebook} target="_blank" rel="noopener nofollow" className="font-semibold text-primary underline">Facebook page ↗</a></li>}
            {card.id_mobile && <li><a href={`tel:${card.id_mobile.replace(/[^\d+]/g, "")}`} className="font-semibold text-primary underline">📱 {card.id_mobile}</a></li>}
          </ul>

          {!mine && rel && !rel.blocked && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {rel.friend === "friends" ? (
                <details className="relative sm:w-44">
                  <summary className={`${btn} btn-primary w-full list-none cursor-pointer`} aria-label={`You and ${card.name} are Friends. Options`}>✓ Friends</summary>
                  <form action={removeFriend} className="mt-2">
                    <input type="hidden" name="member_id" value={id} /><input type="hidden" name="back" value={here} /><input type="hidden" name="what" value="unfriended" />
                    <button className={`${btn} btn-outline w-full`} aria-label={`Unfriend ${card.name}`}>Unfriend</button>
                  </form>
                </details>
              ) : <div className="sm:w-44"><FriendButton p={tile} back={here} /></div>}
              {rel.friend === "received" && <div className="sm:w-36"><DeleteRequest p={tile} back={here} /></div>}
              <div className="sm:w-36"><FollowButton memberId={id} following={rel.following} back={here} name={card.name} /></div>
              {(
                <form action={startConversation} className="sm:w-36"><input type="hidden" name="member_id" value={id} /><input type="hidden" name="back" value={here} />
                  <button className={`${btn} btn-outline w-full`} aria-label={`Message ${card.name}`}>Message</button></form>
              )}
              <div className="sm:w-36"><ShareButton path={here} title={`${card.name} on FLAME PH`} text={`${card.name}'s business card on FLAME PH`} /></div>
            </div>
          )}
          {mine && <div className="mt-4 w-40"><ShareButton path={here} title={`${card.name} on FLAME PH`} text={`My business card on FLAME PH`} /></div>}
          {!mine && rel?.blocked && <p className="mt-3 text-sm text-muted">You blocked {card.name}. Unblock them in <Link href="/friends?tab=privacy" className="underline">Muted and blocked</Link>.</p>}
          {!card.full && <p className="mt-3 text-sm text-muted">More of this card (photo, badges, points and activity) shows after FLAME PH finishes a small database update.</p>}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          {/* The FLAME PH digital ID: what a member would hand over at a meeting (premium ID, owner ask 22 Dec 2026). */}
          <section aria-labelledby="id-h" className="space-y-2">
            <h2 id="id-h" className="text-lg font-bold">{mine ? "Your FLAME PH digital ID" : "FLAME PH digital ID"}</h2>
            {card.member_code ? <DigitalIdPanel card={card} mine={mine} /> : <p className="text-sm text-muted">The digital ID shows after FLAME PH finishes a small database update.</p>}
            <p className="text-xs text-muted">{card.member_code ? `FLAME PH member ${card.member_code}` : "FLAME PH member"}{since ? ` · since ${since}` : ""} · <span className="font-semibold text-flame-strong">{level.name} level</span></p>
          </section>

          <Box id="badges" title="FLAME PH badges and rewards">
            <ul className="grid grid-cols-2 gap-2 text-sm">
              <li className="rounded-xl bg-bg-warm p-3"><span className="block text-xs text-muted">Rewards level</span><strong className="flex items-center gap-1.5 text-base">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={gemSvg(level.name)} alt="" width={20} height={20} />{level.name}
                </strong></li>
              <li className="rounded-xl bg-bg-warm p-3"><span className="block text-xs text-muted">Points earned</span><strong className="text-base">{card.points_earned.toLocaleString("en-PH")}</strong></li>
              <li className="rounded-xl bg-bg-warm p-3"><span className="block text-xs text-muted">Trust badge</span><strong className="text-base">{trust ? `🏅 ${trust}` : "Not yet"}</strong></li>
              <li className="rounded-xl bg-bg-warm p-3"><span className="block text-xs text-muted">Rating from deals</span><strong className="text-base">{rep?.rating_avg ? `★ ${rep.rating_avg.toFixed(1)} (${rep.rating_count})` : "No ratings yet"}</strong></li>
            </ul>
            <ul className="flex flex-wrap gap-2 text-xs">
              {biz?.verified && <li className="rounded-full bg-ok-soft px-2.5 py-1 font-semibold text-ok">✓ Verified business</li>}
              {rep?.vetted && <li className="rounded-full bg-ok-soft px-2.5 py-1 font-semibold text-ok">Vetted member</li>}
              {tier && <li className="rounded-full bg-primary-soft px-2.5 py-1 font-semibold text-primary">{tier}</li>}
              {card.minisites.length > 0 && <li className="rounded-full bg-flame-soft px-2.5 py-1 font-semibold text-flame-strong">Has a mini-website</li>}
              {endorsements.map(([t, n]) => <li key={t} className="rounded-full border border-line px-2.5 py-1">{t} · {n}</li>)}
            </ul>
            <p className="text-xs text-muted">Levels go by points earned in total on the FLAME PH sites. Trust badges count deals both members confirmed. <Link href="/account/rewards" className="underline">How points work</Link></p>
          </Box>

          <Box id="about" title="About">
            <ul className="space-y-2 text-sm">
              {type && <Fact icon="👤">{MEMBER_TYPES[type].label}</Fact>}
              {card.business_stage && STAGE_WORDS[card.business_stage] && <Fact icon="📈">{STAGE_WORDS[card.business_stage]}</Fact>}
              {place && <Fact icon="📍">Based in {place}</Fact>}
              {card.chapter && <Fact icon="🤝">Member of the {card.chapter.name} chapter</Fact>}
              {since && <Fact icon="🔥">FLAME PH member since {since}</Fact>}
            </ul>
            {card.industries.length > 0 && (
              <div><p className="mb-1 text-xs font-semibold text-muted">Interested in</p>
                <ul className="flex flex-wrap gap-1.5">{card.industries.slice(0, 8).map((i) => <li key={i}><Link href={`/members?industry=${encodeURIComponent(i)}`} className="chip min-h-9 content-center text-xs">{i}</Link></li>)}</ul></div>
            )}
          </Box>
        </div>

        <div className="space-y-4">
          <Box id="business" title="Business">
            {biz ? (
              <>
                <div>
                  <p className="font-bold">{biz.name}</p>
                  {biz.description && <p className="mt-1 line-clamp-4 text-sm text-muted">{biz.description}</p>}
                </div>
                {card.minisites.map((s) => (
                  <div key={s.slug} className="space-y-2" data-minisite-preview>
                    <MinisiteThumb href={minisiteUrl(s.slug)} name={s.name} />
                    <a href={minisiteUrl(s.slug)} className={`${btn} btn-outline w-full`} target="_blank" rel="noopener">Visit mini-website{card.minisites.length > 1 ? `: ${s.name}` : ""} ↗</a>
                  </div>
                ))}
                <Link href={`/members/${biz.slug}`} className={`${btn} btn-primary w-full`}>View in Business directory</Link>
                {card.business_count > 1 && <p className="text-xs text-muted">{card.name} has {card.business_count} businesses in the directory.</p>}
              </>
            ) : card.minisites.length > 0 ? (
              <div className="space-y-3">
                {card.minisites.map((s) => (
                  <div key={s.slug} className="space-y-2" data-minisite-preview>
                    <MinisiteThumb href={minisiteUrl(s.slug)} name={s.name} />
                    <a href={minisiteUrl(s.slug)} className={`${btn} btn-primary w-full`} target="_blank" rel="noopener">Visit {s.name} ↗</a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">{mine ? <>You have no public listing yet. <Link href="/account/business" className="font-semibold underline">List your business</Link> so members can find it.</> : `${card.name} has no public business listing yet. Send a message to ask what they offer.`}</p>
            )}
          </Box>

          {(card.about_business || card.offerings || card.looking_for || mine) && (
            <Box id="profile" title={mine ? "Your business profile" : `About ${card.name}`}>
              {card.about_business && <div><h3 className="text-sm font-bold text-muted">Business background</h3><p className="whitespace-pre-line text-sm">{card.about_business}</p></div>}
              {card.offerings && <div><h3 className="text-sm font-bold text-muted">Products and services</h3><p className="whitespace-pre-line text-sm">{card.offerings}</p></div>}
              {card.looking_for && (
                <div className="rounded-xl bg-flame-soft p-3"><h3 className="text-sm font-bold text-flame-strong">Looking for from FLAME PH members</h3><p className="whitespace-pre-line text-sm">{card.looking_for}</p></div>
              )}
              {mine && !(card.about_business && card.offerings && card.looking_for) && (
                <p className="text-sm text-muted">Tell members about your business, what you offer and what you are looking for, so they know how to work with you.{" "}
                  <Link href="/account/profile#business-profile" className="font-semibold underline">Add them to your profile</Link></p>
              )}
            </Box>
          )}

          {card.affiliations.length > 0 && (
            <Box id="affiliations" title="Affiliations">
              <ul className="space-y-2 text-sm">
                {card.affiliations.map((a, i) => (
                  <li key={i} className="flex items-start gap-2.5"><span aria-hidden className="w-5 shrink-0 text-center">🏛️</span>
                    <span className="min-w-0"><b>{a.org}</b>{a.position ? <> · {a.position}</> : null}{a.chapter ? <span className="block text-xs text-muted">{a.chapter}</span> : null}</span></li>
                ))}
              </ul>
            </Box>
          )}

          {!mine && (
            <Box id="together" title="Work together">
              <p className="text-sm text-muted">Start a conversation, a request for a quote or a group order. Everything stays on FLAME PH, so confirmed deals count toward both your trust badges.</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <form action={startConversation}><input type="hidden" name="member_id" value={id} /><input type="hidden" name="back" value={here} />
                  <button className={`${btn} btn-outline w-full`}>💬 Message</button></form>
                <Link href={`/requests/new?to=${id}`} className={`${btn} btn-outline`}>📝 Ask for a quote</Link>
                <Link href={`/group-order/new?to=${id}`} className={`${btn} btn-outline`}>📦 Group order</Link>
              </div>
            </Box>
          )}

          <Box id="activity" title="Activity on FLAME PH">
            <ul className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
              {[["Posts", card.posts], ["Groups", card.groups], ["Group buys", card.group_buys], ["Deals confirmed", rep?.counted ?? 0]].map(([l, n]) => (
                <li key={l as string} className="rounded-xl bg-bg-warm p-2"><strong className="block text-lg">{(n as number).toLocaleString("en-PH")}</strong><span className="text-xs text-muted">{l}</span></li>
              ))}
            </ul>
            {posts.length > 0 && (
              <ul className="divide-y divide-line">
                {posts.map((p) => (
                  <li key={p.id} className="py-2">
                    <Link href={`/posts/${p.id}`} className="block min-h-11 hover:underline">
                      <span className="text-xs font-semibold text-flame-strong">{KIND_WORDS[p.kind] ?? "Post"} · {new Date(p.created_at).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}</span>
                      <span className="line-clamp-2 block text-sm">{p.body}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {groups.length > 0 && (
              <div><p className="mb-1 text-xs font-semibold text-muted">Groups</p>
                <ul className="flex flex-wrap gap-1.5">{groups.map((g) => <li key={g.slug}><Link href={`/groups/${g.slug}`} className="chip min-h-9 content-center text-xs">{g.name}</Link></li>)}</ul></div>
            )}
            {posts.length === 0 && groups.length === 0 && <p className="text-sm text-muted">No posts or groups to show yet.</p>}
          </Box>

          {!mine && rel && (
            <div className="card p-3"><MoreOptions memberId={id} name={card.name} rel={rel} back={here} /></div>
          )}
        </div>
      </div>
      <BackToList className="mx-auto" />
    </div>
  );
}
