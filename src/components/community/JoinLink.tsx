"use client";
import { sendCommunityClick, type Track } from "./track";

/** The Join / Follow / Subscribe button: opens the real community in a new tab, and (on public pages) counts the press. */
export function JoinLink({ href, label, aria, track }: { href: string; label: string; aria: string; track?: Track }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-primary min-h-11 w-full" aria-label={aria}
      onClick={() => sendCommunityClick(track, "join")} onAuxClick={() => sendCommunityClick(track, "join")}>{label}</a>
  );
}
