"use client";
import { useState } from "react";
import { recordPostShare } from "@/app/account/feed-actions";
import { checkPoints } from "@/components/points/PointsPop";
import { ShareSheet } from "@/components/share/ShareSheet";

/**
 * Share a post or a member's card: opens the one share sheet (components/share/ShareSheet).
 * text: a note saying the post comes from FLAME PH, its kind and who posted it (share-message.ts); for an investor/funder post
 * it carries the short warning and the link to the full reminder. It travels with the link and is copied with it.
 * rich: the author's own signed link, whose chat preview shows the post's first words and photo (share-link-server.ts).
 * postId: the post, so a share (share sheet, a chat app or Copy) earns reward points (0061). Saved in the background.
 */
export function ShareButton({ path, title, text, rich = false, postId }: { path: string; title: string; text?: string; rich?: boolean; postId?: string }) {
  const [open, setOpen] = useState(false);
  const shared = () => { if (postId) void recordPostShare(postId).then(checkPoints, () => {}); };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost min-h-11 w-full flex-col gap-0 px-1 text-xs" aria-label={`Share: ${title}`} aria-haspopup="dialog">
        <span aria-hidden className="text-base leading-none">↗</span><span aria-hidden>Share</span>
      </button>
      {open && (
        <ShareSheet item={{ title, url: `${window.location.origin}${path}`, captions: text ? [{ lang: "own", text }] : [] }} onShared={shared} onClose={() => setOpen(false)}
          note={postId ? <p className="text-sm text-muted">{rich ? "Your post's first words and photo show in the chat preview." : "The chat shows a FLAME PH card with the kind of post. Members log in to read it."}</p> : null} />
      )}
    </>
  );
}
