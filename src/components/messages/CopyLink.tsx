"use client";
import { useEffect, useState } from "react";

/** An invite link with Copy and (on phones) Share. */
export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare("share" in navigator); }, []);
  return (
    <div className="space-y-2">
      <label htmlFor="invite-link" className="sr-only">Invite link</label>
      <input id="invite-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="input min-h-12 w-full text-[16px]" />
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="btn btn-primary min-h-12 w-full"
          onClick={() => void navigator.clipboard?.writeText(url).then(() => { setDone(true); window.setTimeout(() => setDone(false), 2500); }, () => undefined)}>
          {done ? "Copied" : "Copy link"}
        </button>
        {canShare && (
          <button type="button" className="btn btn-outline min-h-12 w-full"
            onClick={() => void navigator.share({ title: "Join my group on FLAME PH", url }).catch(() => undefined)}>Share</button>
        )}
      </div>
      <p className="sr-only" aria-live="polite">{done ? "Invite link copied" : ""}</p>
    </div>
  );
}
