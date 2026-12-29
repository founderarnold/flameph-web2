import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { TabShell } from "@/components/shell/TabShell";
import { LinkList, MySignups, Stats } from "@/components/workspace/MySignups";
import { ShareAction } from "@/components/share/ShareAction";
import { inviteCaptions } from "@/lib/share-kit";
import { Notice } from "@/components/ui";
import { mySignups } from "@/lib/role-signups-server";
import { ORG } from "@/lib/site";
import { POINTS } from "@/lib/growth";
import { goHref } from "@/lib/ecosystem";
import { loadShareConf } from "@/lib/share-earn-server";

export const metadata = { title: "Affiliate dashboard", robots: { index: false } };

/**
 * Affiliates (1 Dec 2026). The affiliate program itself is not open yet and no affiliate role exists; this is the
 * member's own dashboard, shown in My Workspaces once they sent the affiliate interest form. It shows that sign-up,
 * and what already works today for every member: their invite link and the members they invited (existing referral points).
 * No commission is promised or recorded here.
 */
export default async function AffiliateDashboard() {
  const { supabase, user } = await requireUser("/workspace/affiliate");
  const [signups, { data: p }, refs, share] = await Promise.all([
    mySignups(user.id, user.email ?? null, !!user.email_confirmed_at),
    supabase.from("profiles").select("member_code").eq("id", user.id).maybeSingle(),
    supabase.rpc("my_referrals"),
    loadShareConf(),
  ]);
  const invited = refs.error ? 0 : Number(refs.data ?? 0);
  const link = p?.member_code ? `${ORG.url}/join?ref=${p.member_code}` : null;

  return (
    <TabShell title="Affiliate Dashboard" fil="Affiliate · Kita sa pag-refer"
      intro="Your affiliate sign-up, your invite link, and the members you have brought in so far.">
      <Notice tone="info">The FLAME PH affiliate program is not open yet. We will tell you when it opens and explain the terms in writing first. Until then you earn Rewards points, not cash, for members you invite.</Notice>

      <MySignups group="affiliate" signups={signups} />

      <Stats items={[
        { label: "Members you invited", value: invited, href: "/account/rewards" },
        { label: "Points from invites", value: invited * POINTS.referral, href: "/account/rewards" },
        { label: "Points per member", value: POINTS.referral },
      ]} />

      <section aria-labelledby="link-h" className="card space-y-2 p-4">
        <h2 id="link-h" className="text-lg font-bold">Your invite link</h2>
        {link ? (
          <>
            <p className="text-sm text-muted">Share it on Facebook, TikTok, group chats or wherever you promote. A member counts once they join with your link and confirm their email.</p>
            <p className="select-all break-all rounded-xl bg-bg-soft p-3 font-mono text-sm">{link}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <ShareAction url={link} title="FLAME PH" captions={inviteCaptions(true)} label="Share my invite link" heading="Invite a friend" />
              <Link href="/account/links" className="btn btn-outline min-h-12 w-full">See my links and results</Link>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">Your member code is not ready yet. Open <a href="/account" className="font-semibold text-primary underline">My account</a> once; your link appears here after that.</p>
        )}
        <p className="text-sm text-muted">Be honest when you promote: FLAME PH membership is free, and never promise income or returns to the people you invite.</p>
      </section>

      <LinkList id="earn-h" title="Other ways to earn today" links={[
        { href: "/account/rewards", label: "My Rewards & Referrals", text: "Your points, badges and rewards you can claim." },
        { href: "/account/links", label: "My links", text: "Every link you can share, in one place, with how many people opened it and what you earned." },
        { href: "/account/rewards/share", label: "Ibahagi at kumita (Share and earn)", text: share.on ? "Open now. Share offers from fellow members and earn points for verified visits and completed sales." : "Share offers from fellow members and earn points for verified visits and completed sales, when it opens." },
        { href: "/real-estate-for-msmes/referral-partner", label: "Real estate referral partners", text: "Refer property buyers and sellers for MSMEs. See which kind of partner you are and what applies to you." },
        { href: "/account/referrals", label: "People I referred (real estate)", text: "Your real estate partner links, the affiliate marketing agreement, and who you introduced." },
        { href: goHref("marketplaceph", "/jobs", "Jobs on MarketplacePH"), label: "Jobs on MarketplacePH", text: "Find paid work, including commission-based selling." },
        { href: "/get-involved/affiliate", label: "Update your affiliate details", text: "Send an updated sign-up if your channels or audience changed." },
      ]} />
    </TabShell>
  );
}
