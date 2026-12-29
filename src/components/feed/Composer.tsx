"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { createPost, type FormState } from "@/app/account/feed-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { INDUSTRIES } from "@/lib/industries";
import { AUDIENCES, POST_KINDS, POST_MAX, classifyPost, linkCount, type Audience, type PostKind } from "@/lib/feed-rules";
import { INVESTOR_GROUP } from "@/lib/groups";
import { InvestorWarning } from "./InvestorWarning";
import { MediaPicker } from "./MediaPicker";
import { StorySoundPicker } from "./StorySoundPicker";
import { parseMedia } from "@/lib/post-media";
import { SHARE_SITES, SHARE_SITE_KEYS, type ShareSite } from "@/lib/shared-stories";

/** The New Post composer. Opens straight away; publishing returns the member to the feed, scrolled to the new post. */
export function Composer({ kind: startKind, category: startCategory, group = null, friendsAvailable = false, userId = null, investorAuthor = false, share: startShare = [], story = false, start }: {
  /** What the story starts with, when it comes from a Share button. The member can change it. */
  start?: { body: string; photo: string };
  kind: PostKind; category: string; group?: { slug: string; name: string } | null; friendsAvailable?: boolean; userId?: string | null;
  /** "Create story" (22 Dec 2026): the text is an optional caption and the Story sound list starts open. */
  story?: boolean;
  /** Sites already ticked under "Also show on" (from "Create story" on that site). */
  share?: ShareSite[];
  /** The member's profile type is "Investor or funder": every post they make is an investor/funder post (0026). */
  investorAuthor?: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(createPost, {});
  const [kind, setKind] = useState<PostKind>((state.values?.kind as PostKind) ?? startKind);
  const [body, setBody] = useState(state.values?.body ?? start?.body ?? "");
  const [audience, setAudience] = useState<Audience>((state.values?.audience as Audience) || "members");
  const [share, setShare] = useState<ShareSite[]>(state.values ? (state.values.share_sites ?? "").split(",").filter((x): x is ShareSite => x in SHARE_SITES) : startShare);
  const canShare = !group && audience === "members";
  const toggleShare = (k: ShareSite, on: boolean) => setShare((cur) => SHARE_SITE_KEYS.filter((x) => (x === k ? on : cur.includes(x))));
  const check = classifyPost(body, group?.slug === INVESTOR_GROUP ? "investor" : kind, investorAuthor);
  const links = linkCount(body);
  return (
    <form action={action} className="space-y-4" aria-describedby={state.error ? "post-error" : undefined}>
      {group && (
        <p className="rounded-xl bg-primary-soft p-3 text-sm">Posting in the group <strong>{group.name}</strong>. All members can see it, in the group and in the feed.
          <input type="hidden" name="group" value={group.slug} /></p>
      )}
      <div>
        {story && <input type="hidden" name="story" value="1" />}
        <label htmlFor="post-body" className="label">{story ? "Caption (optional)" : "Your post"}</label>
        <textarea id="post-body" name="body" required={!story} rows={start ? 8 : story ? 3 : 6} maxLength={POST_MAX} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={story ? "Say something about your story…" : kind === "question" ? "What would you like to ask other members?" : kind === "request" ? "What are you looking for? Include the quantity and your city." : kind === "fulfillment" ? "What can you produce, pack or deliver for other members? Include your capacity and area." : "Share an update with FLAME PH members…"}
          className="input w-full text-[16px]" aria-describedby="post-count" autoFocus={!story} />
        <p id="post-count" className="mt-1 text-right text-xs text-muted" aria-live="polite">{body.length} / {POST_MAX}{links > 3 ? " · Please keep it to 3 links or fewer" : ""}</p>
      </div>

      {userId && <MediaPicker userId={userId} initial={parseMedia(state.values?.media ?? "[]", userId)} initialLink={state.values?.video_url ?? ""} bring={state.values ? undefined : start?.photo} />}

      {/* Story sound (0069): plays when the photo or video is viewed as a story. */}
      <StorySoundPicker initial={state.values?.story_sound ?? ""} open={story} />

      <fieldset>
        <legend className="label">What are you sharing?</legend>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.keys(POST_KINDS) as PostKind[]).map((k) => (
            <label key={k} className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 text-sm ${kind === k ? "border-primary bg-primary-soft" : "border-line"}`}>
              <span className="flex items-center gap-2 font-semibold">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4" />
                {POST_KINDS[k].label}
              </span>
              <span className="hidden text-xs text-muted sm:block">{POST_KINDS[k].help}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="post-category" className="label">Industry</label>
        <select id="post-category" name="category" required defaultValue={state.values?.category ?? startCategory} className="input min-h-11 w-full">
          <option value="">Choose an industry</option>
          {INDUSTRIES.map((i) => (
            <optgroup key={i.name} label={i.name}>
              <option value={i.name}>{i.name} (general)</option>
              {i.subs.map((s) => <option key={s} value={`${i.name}||${s}`}>{s}</option>)}
            </optgroup>
          ))}
        </select>
        <p className="mt-1 text-sm text-muted">Members filter the feed and the forum by industry.</p>
      </div>

      {!group && friendsAvailable && (
        <fieldset>
          <legend className="label">Who can see it?</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {(Object.keys(AUDIENCES) as Audience[]).map((a) => (
              <label key={a} className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 text-sm ${audience === a ? "border-primary bg-primary-soft" : "border-line"}`}>
                <span className="flex items-center gap-2 font-semibold">
                  <input type="radio" name="audience" value={a} checked={audience === a} onChange={() => setAudience(a)} className="size-4" />
                  {AUDIENCES[a].label}
                </span>
                <span className="text-xs text-muted">{AUDIENCES[a].help}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {canShare && (
        // Shared stories (0060, owner 20 Dec 2026): show this post on the other FLAME PH sites too. Off unless ticked.
        <fieldset data-composer="share-sites" className="rounded-xl border border-line p-3">
          <legend className="label px-1">Also show on other FLAME PH sites</legend>
          <p className="text-sm text-muted">Your photo or video shows in the Stories row of the sites you tick, with your name and the first line of your post, for 3 days. <strong className="text-fg">Anyone visiting those sites can see it</strong>, signed in or not. Posts without a photo or video are not shown there.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {SHARE_SITE_KEYS.map((k) => (
              <label key={k} className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-sm ${share.includes(k) ? "border-primary bg-primary-soft" : "border-line"}`}>
                <input type="checkbox" name="share_sites" value={k} checked={share.includes(k)} onChange={(e) => toggleShare(k, e.target.checked)} className="mt-0.5 size-5 shrink-0" />
                <span><span className="block font-semibold">{SHARE_SITES[k].label}</span><span className="block text-xs text-muted">{SHARE_SITES[k].text}</span></span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">You can stop showing it there anytime from your post.</p>
        </fieldset>
      )}

      {check.kind === "investor" && (
        <div>
          <p className="mb-2 text-sm font-semibold">{investorAuthor ? "Your profile type is Investor or funder, so this warning is always shown on your posts and their replies. It can't be removed. Members see the short form, with the full reminder one tap away:" : kind === "investor" ? "This warning is always shown on your post and its replies. Members see the short form, with the full reminder one tap away:" : "Your post mentions investment or funding, so this warning will be shown on it and its replies. Members see the short form, with the full reminder one tap away:"}</p>
          <InvestorWarning open />
        </div>
      )}
      {check.held && (
        <p role="note" className="rounded-xl bg-warn-soft p-3 text-sm text-fg">Posts that promise guaranteed, fixed or risk-free returns, or that use pyramid, MLM or recruitment structures, are checked by a FLAME PH moderator before other members see them.</p>
      )}

      <p className="text-sm text-muted">{audience === "friends" && !group ? "Only your Friends will see this post." : "Only signed-in FLAME PH members see posts."} Please follow the <Link href="/membership/terms" className="underline">Community Guidelines</Link>. FLAME PH never handles payment between members.</p>
      {state.error && <p id="post-error" role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">{state.error}</p>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton className="btn btn-primary min-h-11 px-6" pendingText="Posting…">{story ? "Share story" : "Post"}</SubmitButton>
        <Link href={group ? `/groups/${group.slug}` : "/home"} className="btn btn-outline min-h-11">Cancel</Link>
      </div>
    </form>
  );
}
