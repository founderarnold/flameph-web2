"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { saveReaction, reactToPost } from "@/app/account/feed-actions";
import { checkPoints } from "@/components/points/PointsPop";
import { REACTIONS, nextReaction, type ReactionKind, type ShownReaction as Shown } from "@/lib/feed-rules";

const KINDS = Object.keys(REACTIONS) as ReactionKind[];

/**
 * The reaction counts and buttons of one post (owner, 21 Dec 2026: on phones the Home feed went blank, only the footer
 * showed, and the like or love appeared late). A press now shows at once and is saved in the background, with no
 * reload of the page and no jump in where the member is reading. If saving fails, the button goes back and says so.
 * Before the page's JavaScript loads, each button is still a plain form (reactToPost), as before.
 * children: the Comment and Share buttons, in the same row.
 */
export function PostReactions({ postId, likes, loves, helpful, mine: initialMine, comments, back, children }: {
  postId: string; likes: number; loves: number; helpful: number; mine: ReactionKind | null; comments: number; back: string; children?: React.ReactNode;
}) {
  const [shown, setShown] = useState<Shown>({ mine: initialMine, count: { like: likes, love: loves, helpful } });
  const [failed, setFailed] = useState(false);
  // What the database last confirmed, and the saves in order, so quick presses land in the order they were made.
  const saved = useRef<Shown>(shown);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<Shown>(shown);

  const press = (e: React.MouseEvent, k: ReactionKind) => {
    e.preventDefault(); // handled here: no form post, no page reload
    const next = nextReaction(latest.current, k);
    latest.current = next;
    setShown(next);
    setFailed(false);
    queue.current = queue.current.then(async () => {
      const res = await saveReaction(postId, next.mine).catch(() => ({ ok: false }));
      if (res.ok) { saved.current = next; checkPoints(); return; }
      // Not saved (offline, signed out or blocked): show what is really saved.
      latest.current = saved.current;
      setShown(saved.current);
      setFailed(true);
    });
  };

  const { mine, count } = shown;
  const total = KINDS.reduce((n, k) => n + count[k], 0);
  return (
    <>
      <p className="mt-3 text-xs text-muted">
        {total > 0 && <span>{KINDS.filter((k) => count[k] > 0).map((k) => `${REACTIONS[k].emoji} ${count[k]}`).join("  ")}</span>}
        {total > 0 && comments > 0 && " · "}
        {comments > 0 && <Link href={`/posts/${postId}`} className="underline">{comments} comment{comments === 1 ? "" : "s"}</Link>}
      </p>
      <div className="mt-2 grid grid-cols-5 gap-1 border-t border-line pt-2">
        {KINDS.map((k) => (
          <form key={k} action={reactToPost}>
            <input type="hidden" name="post_id" value={postId} /><input type="hidden" name="kind" value={k} />
            <input type="hidden" name="current" value={mine ?? ""} /><input type="hidden" name="back" value={back} />
            <button onClick={(e) => press(e, k)} aria-pressed={mine === k} aria-label={`${REACTIONS[k].label}${count[k] ? `, ${count[k]}` : ""}`}
              className={`btn min-h-11 w-full flex-col gap-0 px-1 text-xs ${mine === k ? "btn-outline border-primary text-primary" : "btn-ghost"}`}>
              <span aria-hidden className="text-base leading-none">{REACTIONS[k].emoji}</span><span aria-hidden>{REACTIONS[k].label}</span>
            </button>
          </form>
        ))}
        {children}
      </div>
      {failed && <p role="alert" className="mt-1 text-xs text-danger">Your reaction wasn&apos;t saved. Please check your connection and try again.</p>}
    </>
  );
}
