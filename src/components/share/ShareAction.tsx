"use client";
import { useState } from "react";
import type { Caption } from "@/lib/share-kit";
import { ShareSheet } from "./ShareSheet";

export const ShareIcon = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7M16 6l-4-4-4 4M12 2v14" /></svg>
);

/** A Share button that opens the one share sheet. `path` (on this site) or a full `url`. */
export function ShareAction({ path, url, title, captions, label = "Share", heading, note, story, className = "btn btn-primary min-h-12 w-full", onShared }: {
  path?: string; url?: string; title: string; captions?: Caption[]; label?: string; heading?: string; note?: React.ReactNode; story?: string; className?: string; onShared?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" data-share-open className={className}><ShareIcon />{label}</button>
      {open && <ShareSheet item={{ title, url: url ?? `${window.location.origin}${path ?? ""}`, captions, story }} heading={heading} note={note} onShared={onShared} onClose={() => setOpen(false)} />}
    </>
  );
}
