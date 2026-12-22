import Link from "next/link";
import { mediaUrl } from "@/lib/content";
import type { Suggestion } from "@/lib/suggestions";
import { MEMBER_TYPES, MEMBER_TYPE_TAGS, isMemberType } from "@/lib/investor";
import { FollowButton } from "./FollowButton";
import { startConversation } from "@/app/account/message-actions";
import { PersonPhoto, MutualFaces } from "@/components/people/PersonPhoto";
import { FriendButton } from "@/components/people/PersonTile";
import { cardHref } from "@/lib/card-links";
import { connectionLabel, mutualLabel, type FriendState } from "@/lib/people-ui";
import type { Mutual } from "@/lib/business-card";

const followersLabel = (n: number) => `${n.toLocaleString("en-PH")} follower${n === 1 ? "" : "s"}`;

/**
 * A member card, like a "People you may know" card on Facebook: a big photo on top (their photo, business logo,
 * business photo or sign-in photo; coloured initials when there is none), name and Verified badge, profile type, business,
 * city and province, followers, mutual friends or why they are suggested, how you are connected, then Add friend,
 * Follow and Message. The photo and name open the member's business card (/card/<id>), for every member, with or
 * without a published listing (before 22 Dec 2026 members without a listing could not be opened).
 */
export function SuggestedMemberCard({ b, following, back, minisite, friend, followsYou, mutual }: {
  b: Suggestion; following: boolean; back: string; minisite?: boolean;
  /** Pass on pages that know Friend state (Find members) to show Add friend / Confirm / Cancel. */
  friend?: FriendState; followsYou?: boolean; mutual?: Mutual | null;
}) {
  const name = b.person_name || b.name;
  const business = b.business_name && b.business_name !== name ? b.business_name : null;
  const place = [b.city, b.province].filter(Boolean).join(", ");
  const photo = mediaUrl(b.avatar_path) ?? mediaUrl(b.logo_url) ?? mediaUrl(b.photo);
  const type = isMemberType(b.member_type) ? b.member_type : null;
  const conn = connectionLabel({ friend, following, followsYou });
  const href = cardHref(b.owner_id);
  return (
    <div className="card flex h-full min-w-0 flex-col overflow-hidden p-0 text-left">
      <Link href={href} tabIndex={-1} aria-hidden className="block"><PersonPhoto name={name} src={photo} square size={200} /></Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-2.5">
        <Link href={href} className="flex min-w-0 items-start gap-1 hover:underline" aria-label={`${name}: open business card`}>
          <span className="line-clamp-2 text-sm font-semibold">{name}</span>
          {b.verified && <span className="shrink-0 rounded-full bg-ok-soft px-1.5 text-xs font-bold text-ok" title="Verified business: FLAME PH checked their DTI, SEC or BMBE documents">✓<span className="sr-only"> Verified</span></span>}
        </Link>
        {type && <span className="line-clamp-2 w-fit max-w-full rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold leading-tight text-primary" title={MEMBER_TYPES[type].label}>
          <span className="sr-only">Profile type: </span>{MEMBER_TYPE_TAGS[type].tag}</span>}
        {business && <span className="line-clamp-2 text-xs font-semibold">{business}</span>}
        {b.sector && <span className="line-clamp-1 text-xs text-muted">{b.sector}</span>}
        {place && <span className="line-clamp-2 text-xs text-muted"><span aria-hidden>📍 </span>{place}</span>}
        {typeof b.followers === "number" && <span className="text-xs text-muted">{followersLabel(b.followers)}</span>}
        {minisite && <span className="w-fit rounded-full bg-flame-soft px-2 py-0.5 text-xs font-semibold text-flame-strong">Has a mini-website</span>}
        {mutual && mutual.count > 0 ? <span className="flex items-center gap-1 text-xs text-muted"><MutualFaces faces={mutual.faces} />{mutualLabel(mutual.count)}</span>
          : b.reason ? <span className="text-xs font-semibold text-primary">{b.reason}</span>
          : Boolean(b.mutual) && <span className="text-xs font-semibold text-primary">{b.mutual} mutual connection{b.mutual === 1 ? "" : "s"}</span>}
        {conn && <span className="text-xs font-semibold text-flame-strong">{conn}</span>}
        <div className="mt-auto grid w-full gap-1.5 pt-1">
          {friend && friend !== "friends" && <FriendButton p={{ id: b.owner_id, name, photo, friend }} back={back} />}
          <FollowButton memberId={b.owner_id} following={following} back={back} name={name} />
          {/* Message (owner, 14 Dec 2026): open a conversation for an inquiry or an order. Plain form, works before JavaScript. */}
          <form action={startConversation}>
            <input type="hidden" name="member_id" value={b.owner_id} />
            <input type="hidden" name="back" value={back} />
            <button className="btn btn-ghost min-h-11 w-full gap-1.5 border border-line px-3 text-sm font-semibold text-primary" aria-label={`Message ${name} for an inquiry or an order`}>
              <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H8l-4 4z" /></svg>
              Message
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
