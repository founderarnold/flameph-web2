import Link from "next/link";
import { POST_KINDS, type PostKind } from "@/lib/feed-rules";
import { SITE_HOST } from "@/lib/share-message";
import { InvestorWarning } from "./InvestorWarning";

/**
 * What a signed-out person sees when they open a shared post link (from Messenger, Viber, SMS…): where they are, what kind of post
 * it is, and a plain way to log in or join. Nothing of the post itself shows. Before this, the link went straight to the log-in form.
 */
export function SharedPostWelcome({ next, kind }: { next: string; kind: PostKind }) {
  const type = POST_KINDS[kind];
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <div className="mx-auto max-w-xl space-y-4" data-post="shared-welcome">
      <section className="card p-5">
        <p className="text-sm font-semibold text-muted">You are on {SITE_HOST}, the FLAME PH website</p>
        <h1 className="mt-1 text-2xl font-bold">A FLAME PH member shared a post with you</h1>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Type of post:</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${kind === "investor" ? "bg-warn-soft text-warn" : "bg-bg-soft text-fg"}`}>{type.label}</span>
          <span className="text-muted">{type.help}</span>
        </p>
        <p className="mt-3">FLAME PH is a free community for Filipino MSMEs and entrepreneurs. Posts are for members only, so please log in to read this one. Joining is free.</p>
        <p lang="fil" className="mt-1 text-sm text-muted">Para sa mga member lang ang mga post. Mag-log in para mabasa ito. Libre ang pagsali.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/login${q}`} className="btn btn-primary min-h-11 px-6">Log in to read the post</Link>
          <Link href={`/join${q}`} className="btn btn-outline min-h-11">Join FLAME PH free</Link>
        </div>
        <p className="mt-4 text-xs text-muted">Safety tip: FLAME PH never asks for your password, PIN or OTP in a chat. Log in only on {SITE_HOST}.</p>
      </section>
      {kind === "investor" && <InvestorWarning />}
    </div>
  );
}
