import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ShareInvite } from "@/components/MenuInstallShare";
import { createAdminClient } from "@/lib/supabase/server";
import { POINTS } from "@/lib/growth";
import { mediaUrl } from "@/lib/content";
import { Notice } from "@/components/ui";
import { redeemReward } from "../actions";
import { reputation } from "@/lib/records-server";
import { FLAME_POINTS, MINISITE_PASS, minisitePass, POINT_UNLOCKS, pointLevel, pointUnlocks, SITE_POINTS, SOCIAL_POINTS_DAY } from "@/lib/ecosystem-points";
import { EcosystemPointsNote } from "@/components/EcosystemPointsNote";
import { loadShareConf } from "@/lib/share-earn-server";
import { pts as fmtPts, shortDate } from "@/lib/share-earn";

export default async function Rewards({ searchParams }: { searchParams: Promise<{ redeem?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireUser("/account/rewards");
  const [{ data: p }, refs, reviews, regs, ms, deals] = await Promise.all([
    supabase.from("profiles").select("member_code").eq("id", user.id).single(),
    supabase.rpc("my_referrals"),
    supabase.from("business_reviews").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("event_registrations").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("member_milestones").select("key", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("deal_participants").select("deal_id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  const [{ data: pts }, { data: items }, { data: claims }, rep, { data: siteRows }] = await Promise.all([
    supabase.rpc("member_points"),
    supabase.from("reward_items").select("*").eq("published", true).order("points_cost").limit(100),
    supabase.from("reward_redemptions").select("id, item_title, points, status, created_at").eq("user_id", user.id).order("created_at", { ascending: false }),
    reputation(supabase, user.id),
    // Points from NegosyoDepot (0059) and from FLAME PH activity (0061). Before 0059 the table is missing and this is empty.
    supabase.from("ecosystem_point_events").select("client, event_type, points, created_at").eq("user_id", user.id).eq("status", "counted"),
  ]);
  // Share and earn (0063): reserved points sit beside the balance, never in it, until they are approved.
  const [shareConf, { data: reservedRows }] = await Promise.all([
    loadShareConf(),
    supabase.from("ecosystem_point_events").select("points, ready_at").eq("user_id", user.id).eq("client", "share").eq("status", "pending"),
  ]);
  const reserved = ((reservedRows ?? []) as { points: number; ready_at: string | null }[]);
  const reservedTotal = reserved.reduce((s, x) => s + Number(x.points || 0), 0);
  const reservedNext = reserved.map((x) => x.ready_at).filter(Boolean).sort()[0] ?? null;
  const n = {
    referral: Number(refs.data ?? 0), review: reviews.count ?? 0, event: regs.count ?? 0, milestone: ms.count ?? 0, deal: deals.count ?? 0, record: rep?.counted ?? 0,
  };
  const rows = [
    { key: "referral" as const, label: "Members you invited", hint: "They join with your link and confirm their email." },
    { key: "event" as const, label: "Trainings and events registered", hint: "Register on the Trainings or Workshops pages." },
    { key: "milestone" as const, label: "Growth milestones reached", hint: "Tick them on your Growth path, or finish your business storefront in My business listing." },
    { key: "review" as const, label: "Reviews written for other members", hint: "Help other buyers decide." },
    { key: "deal" as const, label: "Buy-together deals joined", hint: "Save money with other members." },
    { key: "record" as const, label: "Transaction records counted", hint: "Deals both members confirmed. A voided record no longer counts." },
  ];
  const events = ((siteRows ?? []) as { client: string; event_type: string; points: number; created_at: string }[]);
  const weekAgo = Date.now() - 7 * 86400000;
  const thisWeek = events.filter((x) => Date.parse(x.created_at) >= weekAgo).reduce((sum, x) => sum + Number(x.points || 0), 0);
  const monthAgo = Date.now() - MINISITE_PASS.days * 86400000;
  const last30 = events.filter((x) => Date.parse(x.created_at) >= monthAgo).reduce((sum, x) => sum + Number(x.points || 0), 0);
  const site = events.filter((x) => x.client === "negosyodepot");
  const shared = events.filter((x) => x.client === "share");
  const sharedTotal = shared.reduce((sum, x) => sum + Number(x.points || 0), 0);
  const siteTotal = site.reduce((sum, x) => sum + Number(x.points || 0), 0);
  const activity = events.filter((x) => x.client === "flameph");
  const activityTotal = activity.reduce((sum, x) => sum + Number(x.points || 0), 0);
  const total = rows.reduce((s, r) => s + n[r.key] * POINTS[r.key], 0) + siteTotal + activityTotal + sharedTotal;
  const level = pointLevel(total);
  const unlocks = pointUnlocks(total);
  const nextUnlock = unlocks.find((u) => !u.unlocked) ?? null;
  const balance = Number((Array.isArray(pts) ? pts[0] : pts)?.balance ?? total);
  const spent = total - balance;
  type Item = { id: string; title: string; description: string | null; points_cost: number; stock: number | null; photo_path: string | null };
  const MSG: Record<string, [string, "ok" | "warn"]> = {
    ok: ["Claimed! FLAME PH will message you about your reward.", "ok"], points: ["You don't have enough points for that yet.", "warn"],
    out: ["Sorry, that reward just ran out.", "warn"], missing: ["That reward is no longer available.", "warn"], error: ["That didn't go through. Please try again.", "warn"],
  };
  const badges = [
    { name: "Ka-FLAME Connector", rule: "Invite 3 members", got: n.referral >= 3 },
    { name: "Lifelong Learner", rule: "Register for 3 events", got: n.event >= 3 },
    { name: "Community Voice", rule: "Write 3 reviews", got: n.review >= 3 },
    { name: "Growth Climber", rule: "Reach 5 milestones", got: n.milestone >= 5 },
    { name: "Bayanihan Buyer", rule: "Join a buy-together deal", got: n.deal >= 1 },
  ];
  const friends = await invitedFriends(user.id);

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-primary">Rewards</h1>
        <p className="mt-2 text-muted">Earn points for helping the community grow.</p>
      </div>
      <section className="card p-5">
        <p className="text-sm font-bold uppercase text-flame-strong">Your points</p>
        <p className="font-display text-5xl font-extrabold tabular-nums text-primary">{balance}</p>
        <p className="mt-2 text-sm text-muted">{total} earned{spent > 0 ? `, ${spent} used` : ""}. Spend them on rewards below.</p>
        {thisWeek > 0 && <p className="mt-2 text-[15px] font-semibold text-ok" data-points-week>You earned {thisWeek} points this week.</p>}
        {nextUnlock && (
          <div className="mt-3" data-next-unlock>
            <p className="text-[15px]"><b>{Math.min(total, nextUnlock.min)} of {nextUnlock.min} points</b><span className="text-muted">, {nextUnlock.toGo} to go for {nextUnlock.name}</span></p>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={`Progress to ${nextUnlock.name}`} aria-valuemin={0} aria-valuemax={nextUnlock.min} aria-valuenow={Math.min(total, nextUnlock.min)}>
              <div className="h-full rounded-full bg-flame" style={{ width: `${Math.max(3, Math.min(100, Math.round((total / nextUnlock.min) * 100)))}%` }} />
            </div>
          </div>
        )}
        {reservedTotal > 0 && <p className="mt-2 text-[15px]" data-points-reserved><b className="tabular-nums text-flame-strong">+{fmtPts(reservedTotal)} nakareserba</b><span className="text-muted"> · magagamit simula {shortDate(reservedNext)}</span></p>}
        <p className="mt-2 text-[15px]" data-points-level><b>Level: {level.name}</b>{level.next ? <span className="text-muted"> · {level.toNext} more points to {level.next}</span> : null}</p>
      </section>

      <section className="card p-5" data-point-unlocks>
        <h2 className="text-xl font-extrabold">Unlock Plus extras with points</h2>
        <p className="mt-1 text-muted">FLAME POS, the business calculators and your mini website stay free. Points you earn unlock extras on top, and they stay unlocked even after you use points on rewards.</p>
        <ul className="mt-3 space-y-3">
          {POINT_UNLOCKS.map((u, i) => {
            const st = unlocks[i];
            return (
              <li key={u.key} className="rounded-xl border border-line p-3" data-unlock={u.key}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{u.name} <span className="font-normal text-muted">· {u.min} points</span></p>
                  <span className={`text-sm font-bold ${st.unlocked ? "text-ok" : "text-muted"}`}>{st.unlocked ? (st.live ? "Unlocked" : "Unlocked · opens soon") : `${st.toGo} more points`}</span>
                </div>
                <p className="text-sm text-muted">{u.tool}: {u.extras}.</p>
                {u.key === "minisite_plus" && st.unlocked && (() => {
                  const pass = minisitePass(total, last30);
                  return <p className="mt-1 text-sm font-semibold" data-minisite-pass>{pass.active ? `Your pass renews: you earned ${pass.last30} points in the last 30 days.` : `Earn ${pass.toRenew} more points this month to keep your 30-day pass going.`}</p>;
                })()}
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={`${u.name} progress`} aria-valuemin={0} aria-valuemax={u.min} aria-valuenow={Math.min(total, u.min)}>
                  <div className={`h-full rounded-full ${st.unlocked ? "bg-ok" : "bg-flame"}`} style={{ width: `${Math.max(3, Math.min(100, Math.round((total / u.min) * 100)))}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {shareConf.on && (
        <section className="card p-5" data-share-earn-card>
          <p className="text-sm font-bold uppercase text-flame-strong">Bago</p>
          <h2 className="text-xl font-extrabold">Ibahagi at kumita</h2>
          <p className="mt-1 text-muted">I-share ang alok ng kapwa negosyante. Kumita ng points kapag may verified na bumisita o bumili. Sa iisang balance mo rin pumapasok.</p>
          <div className="mt-3 grid gap-2 min-[400px]:grid-cols-2">
            <Link href="/account/rewards/share" className="btn btn-flame min-h-12">Tingnan ang mga alok</Link>
            <Link href="/account/rewards/share#history" className="btn btn-outline min-h-12">Kasaysayan ko</Link>
          </div>
        </section>
      )}

      <EcosystemPointsNote live={shareConf.on} />

      <section id="invite" className="card scroll-mt-24 p-5">
        <h2 className="text-xl font-extrabold">Invite fellow entrepreneurs</h2>
        <p className="mt-1 text-muted">Copy your link, or send it by SMS or Messenger. You get {POINTS.referral} points for each friend who joins with it and confirms their email.</p>
        <div className="mt-3"><ShareInvite code={p?.member_code} signedIn /></div>
        <h3 className="mt-5 font-bold">Friends who joined with your link</h3>
        {friends.length === 0 ? <p className="mt-1 text-sm text-muted">No one yet. Share your link to start earning.</p> : (
          <ul className="mt-2 divide-y divide-line text-[15px]" data-invited-friends>
            {friends.map((f, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-semibold">{f.name}</span> <span className="text-sm text-muted">joined {new Date(f.joined).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}</span></span>
                {f.counted ? <span className="text-sm font-bold text-ok">+{POINTS.referral} points</span> : <span className="text-sm text-muted">Waiting for email confirmation</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="points-tips" className="card scroll-mt-24 p-5" data-points-tips>
        <h2 className="text-xl font-extrabold">What are FLAME PH reward points?</h2>
        <p className="mt-1 text-muted">Points are our way of saying salamat for helping the community grow. They are free, and you never pay for them.</p>
        <ul className="mt-3 space-y-2 text-[15px]">
          <li>💡 <b>Invite friends.</b> {POINTS.referral} points for every friend who joins with your link and confirms their email. 10 friends = {POINTS.referral * 10} points.</li>
          <li>💡 <b>Join events and trainings</b> ({POINTS.event} points each), <b>write reviews</b> for other members ({POINTS.review}), <b>reach growth milestones</b> ({POINTS.milestone}) and <b>join buy-together deals</b> ({POINTS.deal}).</li>
          <li>💡 <b>Be active on FLAME PH.</b> {FLAME_POINTS.member_profile_complete.points} points for a complete profile, {FLAME_POINTS.business_listed.points} for each business in the directory (up to 3), {FLAME_POINTS.mph_store_opened.total} for opening your MarketplacePH storefront, {FLAME_POINTS.group_buy_posted.points} for starting a group buy, {FLAME_POINTS.post_created.points} for a post ({FLAME_POINTS.post_created.points + FLAME_POINTS.post_media.points} with a photo or video), {FLAME_POINTS.story_shared.points} for showing it as a story, {FLAME_POINTS.friend_added.points} for a new friend, and 1 for each follow, like, love or comment you give and each follower, like, love or share you get. Sharing a post gives {FLAME_POINTS.post_shared.points}. Up to {SOCIAL_POINTS_DAY} points a day from social activity, and 100 a day in all. Unliking, unfollowing or deleting takes the points back.</li>
          <li>💡 <b>Use NegosyoDepot.</b> {SITE_POINTS.first_listing_approved.points} points when your first listing is approved, {SITE_POINTS.deal_confirmed.points} for each deal both sides confirm, {SITE_POINTS.quote_answered_fast.points} for answering a quote request within 48 hours, and {SITE_POINTS.referral_first_listing.points} when a friend you invited gets their first listing approved. Up to 100 points a day from NegosyoDepot.</li>
          <li>🎁 <b>Use them anywhere in the FLAME PH ecosystem</b>, on rewards below, like event perks and priority booths, FLAME PH merch and partner discounts. FLAME PH adds new ways to use points for activities, features and events over time.</li>
          <li>📌 Points have no cash value and can&apos;t be sold or transferred. A friend counts once, and only when they really join.</li>
        </ul>
      </section>

      <section id="catalog" className="scroll-mt-24">
        <h2 className="text-xl font-extrabold">Use your points</h2>
        {sp.redeem && MSG[sp.redeem] && <div className="mt-3"><Notice tone={MSG[sp.redeem][1]}>{MSG[sp.redeem][0]}</Notice></div>}
        {(items ?? []).length === 0 ? <p className="mt-2 text-muted">FLAME PH is lining up rewards like priority expo booths, merch and partner discounts. Keep earning points.</p> : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {((items ?? []) as Item[]).map((it) => (
              <li key={it.id} className="card flex flex-col p-4">
                {it.photo_path && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(it.photo_path)!} alt="" className="mb-3 aspect-[16/9] w-full rounded-lg object-cover" />
                )}
                <p className="font-bold">{it.title}</p>
                {it.description && <p className="text-sm text-muted">{it.description}</p>}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                  <span className="font-extrabold text-primary">{it.points_cost} points{it.stock !== null && <span className="ml-2 text-sm font-semibold text-muted">{it.stock} left</span>}</span>
                  <form action={redeemReward}><input type="hidden" name="item_id" value={it.id} />
                    <button className="btn btn-primary min-h-9 px-3 text-sm" disabled={balance < it.points_cost || it.stock === 0}>{balance < it.points_cost ? `Need ${it.points_cost - balance} more` : it.stock === 0 ? "Out of stock" : "Claim"}</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
        {(claims ?? []).length > 0 && (
          <ul className="mt-4 space-y-1 text-sm">
            {(claims ?? []).map((c) => <li key={c.id}>{c.item_title} · {c.points} points · <span className="font-semibold capitalize">{c.status === "pending" ? "being prepared" : c.status}</span></li>)}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-xl font-extrabold">How you earned them</h2>
        <div className="card mt-3 overflow-x-auto">
          <table className="w-full text-left text-[15px]">
            <thead className="border-b border-line bg-bg-soft"><tr><th className="px-4 py-2">Activity</th><th className="px-4 py-2 text-right">Count</th><th className="px-4 py-2 text-right">Points</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-line last:border-0">
                  <td className="px-4 py-2"><p className="font-semibold">{r.label}</p><p className="text-sm text-muted">{r.hint} {POINTS[r.key]} points each.</p></td>
                  <td className="px-4 py-2 text-right tabular-nums">{n[r.key]}</td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{n[r.key] * POINTS[r.key]}</td>
                </tr>
              ))}
              {activityTotal > 0 && (
                <tr className="border-b border-line last:border-0" data-activity-points>
                  <td className="px-4 py-2"><p className="font-semibold">FLAME PH activity</p><p className="text-sm text-muted">Your profile, businesses, posts, stories, friends, follows, likes, comments, shares, group buys and MarketplacePH storefront.</p></td>
                  <td className="px-4 py-2 text-right tabular-nums">{activity.length}</td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{activityTotal}</td>
                </tr>
              )}
              {sharedTotal > 0 && (
                <tr className="border-b border-line last:border-0" data-share-points>
                  <td className="px-4 py-2"><p className="font-semibold">Ibahagi at kumita</p><p className="text-sm text-muted">Verified visits and completed sales from offers you shared. Only approved points are here.</p></td>
                  <td className="px-4 py-2 text-right tabular-nums">{shared.length}</td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{sharedTotal}</td>
                </tr>
              )}
              {siteTotal > 0 && (
                <tr className="border-b border-line last:border-0" data-site-points>
                  <td className="px-4 py-2"><p className="font-semibold">NegosyoDepot activity</p><p className="text-sm text-muted">Listings approved, quick quote answers and deals confirmed on NegosyoDepot. A cancelled deal no longer counts.</p></td>
                  <td className="px-4 py-2 text-right tabular-nums">{site.length}</td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{siteTotal}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-xl font-extrabold">Badges</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {badges.map((b) => (
            <li key={b.name} className={`card flex items-center gap-3 p-4 ${b.got ? "" : "opacity-70"}`}>
              <span aria-hidden className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg font-extrabold ${b.got ? "bg-flame text-white" : "border-2 border-dashed border-line text-muted"}`}>{b.got ? "★" : "☆"}</span>
              <div><p className="font-bold">{b.name}</p><p className="text-sm text-muted">{b.got ? "Earned" : b.rule}</p></div>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-sm text-muted">See also your <Link href="/account/growth" className="underline">Growth path</Link>.</p>
    </div>
  );
}

/** Friends who joined with this member's link (profiles.referred_by, set at sign-up). Read with the server key, only rows
 *  pointing at this signed-in member; shows a first name only. "Counted" = email confirmed, the same rule as my_referrals(). */
async function invitedFriends(uid: string): Promise<{ name: string; joined: string; counted: boolean }[]> {
  const admin = createAdminClient();
  if (!admin) return [];
  const { data } = await admin.from("profiles").select("id, full_name, created_at").eq("referred_by", uid).order("created_at", { ascending: false }).limit(50);
  const rows = (data ?? []) as { id: string; full_name: string | null; created_at: string }[];
  return Promise.all(rows.map(async (r) => {
    const { data: u } = await admin.auth.admin.getUserById(r.id).catch(() => ({ data: null }));
    return { name: r.full_name?.trim().split(/\s+/)[0] || "A new member", joined: r.created_at, counted: !!u?.user?.email_confirmed_at };
  }));
}
