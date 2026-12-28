import Link from "next/link";
import { ShareAction } from "@/components/share/ShareAction";
import { ThankYouButton } from "@/components/points/ThankYouButton";
import { ShareEarnButton } from "@/components/points/ShareEarnButton";
import { requireUser } from "@/lib/auth";
import { isApprovedListing } from "@/lib/directory-feed";
import { POINTS } from "@/lib/growth";
import { FRIENDS_SHOWN, invitedFriends, thankedChats, type InvitedFriend } from "@/lib/invited-friends";
import { linkTotals, offerResults, type EventRow, type LinkRow } from "@/lib/my-links";
import { pts, SITE_NAMES, type ShareSite } from "@/lib/share-earn";
import { liveOffers, loadShareConf } from "@/lib/share-earn-server";
import { inviteCaptions, shareLinkFor, thankYouText } from "@/lib/share-kit";
import { opensFor } from "@/lib/share-opens";
import { myOpenTotals } from "@/lib/share-opens-server";
import { ORG } from "@/lib/site";

export const metadata = { title: "My links", robots: { index: false } };

type Campaign = { id: string; title: string; site: ShareSite };

/**
 * My links: the member's invite link, their Share and earn links and their business pages in one place, each with one
 * Share button and what came of it. Read with the member's own login: the database only gives each member their own
 * links and numbers. Nobody's name is shown for an open or a visit; friends who joined show a first name only. Phones: one column; two columns from 768px.
 */
export default async function MyLinks() {
  const { supabase, user } = await requireUser("/account/links");
  const conf = await loadShareConf();
  const [{ data: prof }, refs, totals, linkRes, eventRes, live, bizRes, friends] = await Promise.all([
    supabase.from("profiles").select("member_code").eq("id", user.id).maybeSingle(),
    supabase.rpc("my_referrals"),
    myOpenTotals(supabase),
    supabase.from("share_links").select("token, campaign_id, created_at").eq("member_id", user.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("ecosystem_point_events").select("event_type, status, points, campaign_id").eq("user_id", user.id).eq("client", "share").limit(1000),
    conf.on ? liveOffers() : Promise.resolve([]),
    supabase.from("businesses").select("name, slug, published, publication_status, lifecycle_status, risk_level").eq("owner_id", user.id).eq("published", true).order("created_at").limit(10),
    invitedFriends(user.id),
  ]);
  const thanked = await thankedChats(supabase, user.id, (friends ?? []).filter((f) => f.counted).map((f) => f.key));
  const links = (linkRes.data ?? []) as LinkRow[];
  const events = (eventRes.data ?? []) as EventRow[];
  const failed = Boolean(refs.error || linkRes.error || eventRes.error);
  const { data: named } = links.length ? await supabase.from("share_campaigns").select("id, title, site").in("id", links.map((l) => l.campaign_id)) : { data: [] };
  const campaigns = new Map(((named ?? []) as Campaign[]).map((c) => [c.id, c]));
  const businesses = ((bizRes.data ?? []) as unknown as Parameters<typeof isApprovedListing>[0][]).filter(isApprovedListing);

  const code = prof?.member_code as string | undefined;
  const joined = Number(refs.data ?? 0);
  const inviteOpen = code ? opensFor(totals, "invite", code) : null;
  const invite = { opened: inviteOpen?.all ?? null, joined, points: joined * POINTS.referral };
  const offers = links.flatMap((l) => {
    const c = campaigns.get(l.campaign_id);
    return c ? [{ link: l, campaign: c, live: live.find((o) => o.id === c.id) ?? null, r: offerResults(l, events, opensFor(totals, "offer", l.token)) }] : [];
  }).sort((a, b) => Number(Boolean(b.live)) - Number(Boolean(a.live)));
  const all = linkTotals(invite, offers.map((o) => o.r));
  const fresh = live.filter((o) => o.pool_left > 0 && !links.some((l) => l.campaign_id === o.id)).length;
  const started = joined > 0 || links.length > 0 || Boolean(inviteOpen?.all);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">My links</h1>
        <p className="mt-1 text-muted">Every link you can share, in one place, and what came of it.</p>
      </div>

      {failed ? (
        <p role="alert" className="rounded-xl bg-warn-soft p-4 font-semibold">Your results could not be loaded right now. Your links still work. Please open this page again in a minute.</p>
      ) : (
        <section aria-label="All my links together" data-links-totals>
          <dl className="grid grid-cols-3 gap-2 sm:gap-3">
            <Total label="Opened" value={all.opened} />
            <Total label="Joined, visited or bought" value={all.acted} />
            <Total label="Points earned" value={all.points} />
          </dl>
          <p className="mt-2 text-sm text-muted">
            {totals ? "Opened = different people each day. We count numbers only, never who opened your link." : "Counting how many people open your links starts soon. Joined, visits and points are already counted."}
          </p>
        </section>
      )}

      {!started && !failed && (
        <ol className="grid gap-2 rounded-2xl bg-primary-soft p-4 sm:grid-cols-3" aria-label="How to start" data-links-guide>
          {[["Pick", "Choose a link below."], ["Share", "Send it to people who know you."], ["See results", "Come back here to see what happened."]].map(([t, d], i) => (
            <li key={t} className="flex items-start gap-3"><span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span><span><b className="block">{t}</b><span className="text-sm text-muted">{d}</span></span></li>
          ))}
        </ol>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <article className="card flex min-w-0 flex-col p-4" data-link="invite">
          <h2 className="text-lg font-extrabold">Invite a friend to FLAME PH</h2>
          <p className="text-sm text-muted">+{POINTS.referral} points when a friend joins with it and confirms their email.</p>
          {code ? (
            <>
              <Address url={shareLinkFor(ORG.url, code)} />
              {!failed && <Results items={[["Opened", invite.opened, inviteOpen?.week], ["Joined", joined], ["Points", invite.points]]} />}
              {joined > 0 && <a href="#friends" className="inline-flex min-h-11 items-center self-start font-semibold text-primary underline">See who joined</a>}
              <div className="mt-auto pt-3"><ShareAction url={shareLinkFor(ORG.url, code)} title="FLAME PH" captions={inviteCaptions(true)} heading="Invite a friend" /></div>
            </>
          ) : <p className="mt-3 text-muted">Your member code is not ready yet. Open <Link href="/account" className="font-semibold text-primary underline">My account</Link> once, then come back.</p>}
        </article>

        {offers.map(({ link, campaign, live: o, r }) => (
          <article key={link.token} className="card flex min-w-0 flex-col p-4" data-link="offer">
            <div className="flex items-start justify-between gap-2">
              <h2 className="min-w-0 text-lg font-extrabold [overflow-wrap:anywhere]">{campaign.title}</h2>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${o ? "bg-ok-soft text-ok" : "bg-bg-soft text-muted"}`}>{o ? "Open" : "Ended"}</span>
            </div>
            <p className="text-sm text-muted">{o ? `${o.business_name} · ` : ""}{SITE_NAMES[campaign.site]}</p>
            <Address url={`${ORG.url}/s/${link.token}`} />
            {!failed && <Results items={[["Opened", r.opened, r.week], ["Visited", r.visited], ...(r.bought || o?.sale_points ? [["Bought", r.bought] as Item] : []), ["Points", r.points]]} />}
            {!failed && r.reserved > 0 && <p className="mt-2 text-sm"><b className="tabular-nums text-flame-strong">+{pts(r.reserved)} points reserved</b><span className="text-muted"> until the check period ends</span></p>}
            {o && (
              <div className="mt-auto pt-3">
                {o.pool_left > 0
                  ? <ShareEarnButton label="Share" offer={{ id: o.id, title: o.title, business: o.business_name, blurb: o.blurb, site: o.site }} />
                  : <p className="font-semibold">The points for this offer are used up for this month.</p>}
              </div>
            )}
          </article>
        ))}

        {conf.on && (
          <article className="card flex min-w-0 flex-col p-4" data-link="more-offers">
            <h2 className="text-lg font-extrabold">{fresh > 0 ? `${fresh} ${fresh === 1 ? "offer" : "offers"} you can still share` : "Offers from fellow members"}</h2>
            <p className="mt-1 text-muted">{fresh > 0 ? "Share an offer from a fellow entrepreneur and earn points for verified visits or completed sales." : "No new offers right now. New ones will show on the Share and earn page."}</p>
            <div className="mt-auto pt-3"><Link href="/account/rewards/share" className={`btn min-h-12 w-full ${fresh > 0 ? "btn-flame" : "btn-outline"}`}>{fresh > 0 ? "See the offers" : "Open Share and earn"}</Link></div>
          </article>
        )}

        {businesses.map((b) => (
          <article key={b.slug} className="card flex min-w-0 flex-col p-4" data-link="business">
            <h2 className="text-lg font-extrabold [overflow-wrap:anywhere]">{b.name}</h2>
            <p className="text-sm text-muted">Your business page. Opens are not counted for this link, and it gives no points.</p>
            <Address url={`${ORG.url}/members/${b.slug}`} />
            <div className="mt-auto pt-3">
              <ShareAction url={`${ORG.url}/members/${b.slug}`} title={b.name} heading="Share my business page" className="btn btn-outline min-h-12 w-full"
                captions={[{ lang: "tl", text: `Bisitahin ang ${b.name} sa FLAME PH.` }, { lang: "en", text: `Visit ${b.name} on FLAME PH.` }]} />
            </div>
          </article>
        ))}
      </div>

      <Friends friends={friends} thanked={thanked} />

      <p className="text-sm text-muted">Share only with people or groups that welcome it. Points are not money. See <Link href="/account/rewards" className="inline-flex min-h-11 items-center font-semibold text-primary underline">all my points and rewards</Link>.</p>
    </div>
  );
}

const FIRST = 10;

/** History of the friends who joined with the invite link, newest first, each with one ready thank-you message. */
function Friends({ friends, thanked }: { friends: InvitedFriend[] | null; thanked: Map<string, string> }) {
  const row = (f: InvitedFriend) => (
    <li key={f.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" data-friend>
      <div className="min-w-0">
        <p className="font-semibold [overflow-wrap:anywhere]">{f.name}</p>
        <p className="text-sm text-muted">Joined {new Date(f.joined).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" })} · {f.counted ? <b className="text-ok">+{POINTS.referral} points</b> : "waiting for them to confirm their email"}</p>
      </div>
      {f.counted && (f.active || thanked.has(f.key)) && <ThankYouButton id={f.key} name={f.name} chat={thanked.get(f.key) ?? null} />}
    </li>
  );
  return (
    <section id="friends" className="card scroll-mt-24 p-4 sm:p-5" data-friends-joined>
      <h2 className="text-lg font-extrabold">Friends who joined with your link</h2>
      {friends === null ? <p role="alert" className="mt-1 font-semibold">This list could not be loaded right now. Please open this page again in a minute.</p>
        : friends.length === 0 ? <p className="mt-1 text-muted">No one yet. When a friend joins with your invite link, they show here and you can thank them.</p> : (
          <>
            <ul className="mt-1 divide-y divide-line">{friends.slice(0, FIRST).map(row)}</ul>
            {friends.length > FIRST && (
              <details className="border-t border-line">
                <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary">Show {friends.length - FIRST} more</summary>
                <ul className="divide-y divide-line">{friends.slice(FIRST).map(row)}</ul>
              </details>
            )}
            {friends.length >= FRIENDS_SHOWN && <p className="mt-2 text-sm text-muted">Showing your newest {FRIENDS_SHOWN} friends.</p>}
            {friends.some((f) => f.counted) && (
              <details className="mt-2 rounded-xl bg-bg-soft px-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">What does the thank you message say?</summary>
                <p className="whitespace-pre-line pb-3 text-sm [overflow-wrap:anywhere]" data-thanks-text>{thankYouText(POINTS.referral)}</p>
              </details>
            )}
          </>
        )}
    </section>
  );
}

type Item = [label: string, value: number | null, week?: number | null];

function Total({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="card flex min-w-0 flex-col-reverse justify-end p-3 sm:p-4">
      <dt className="text-xs font-semibold text-muted sm:text-sm">{label}</dt>
      <dd className="font-display text-2xl font-extrabold tabular-nums text-primary [overflow-wrap:anywhere] sm:text-3xl">{value === null ? "Soon" : pts(value)}</dd>
    </div>
  );
}

function Address({ url }: { url: string }) {
  return <p className="mt-3 select-all rounded-lg bg-bg-soft px-3 py-2 font-mono text-sm [overflow-wrap:anywhere]">{url.replace(/^https:\/\//, "")}</p>;
}

/** The numbers of one link, side by side. A number that is not counted yet says "Soon", never a false zero. */
function Results({ items }: { items: Item[] }) {
  return (
    <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2" data-link-results>
      {items.map(([label, value, week]) => (
        <div key={label} className="flex min-w-14 flex-col-reverse justify-end">
          <dt className="text-xs text-muted">{label}{week ? <span className="block">{pts(week)} in 7 days</span> : null}</dt>
          <dd className="text-xl font-extrabold tabular-nums">{value === null ? "Soon" : pts(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
