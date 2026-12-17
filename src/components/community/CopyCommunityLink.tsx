"use client";
import { useEffect, useRef, useState } from "react";
import { sendCommunityClick, type Track } from "./track";

// "Copy Link to Paste to Browser" (owner's master prompt, section 11). Copies the exact community address, never this
// page's address. Says "Copied" ONLY after the copy really worked, for about 5 seconds, then goes back. If the phone or
// in-app browser (Facebook, Messenger) won't allow copying, it shows the full link, selected, with how to copy it by hand.
// Each card has its own button, so copying one never changes another.

export function CopyCommunityLink({ url, name, track }: { url: string; name: string; track?: Track }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (state === "failed") { field.current?.focus(); field.current?.select(); } }, [state]);

  async function copy() {
    window.clearTimeout(timer.current);
    let ok = false;
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) { await navigator.clipboard.writeText(url); ok = true; }
    } catch { ok = false; }
    if (!ok) {
      // Older in-app browsers: copy from a hidden text box. document.execCommand returns false when it didn't copy.
      try {
        const t = document.createElement("textarea");
        t.value = url; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
        document.body.appendChild(t); t.select(); t.setSelectionRange(0, url.length);
        ok = document.execCommand("copy");
        t.remove();
      } catch { ok = false; }
    }
    setState(ok ? "copied" : "failed");
    if (ok) { timer.current = window.setTimeout(() => setState("idle"), 5000); sendCommunityClick(track, "copy"); }
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={copy}
        className={`btn btn-sm min-h-11 w-full whitespace-normal ${state === "copied" ? "border-ok bg-ok-soft text-ok" : "btn-outline"}`}>
        {state === "copied" ? "✓ Copied. Ready to Paste to Browser" : "Copy Link to Paste to Browser"}
      </button>
      {track && state !== "failed" && <p lang="fil" className="text-center text-xs text-muted">I-paste sa browser kung hindi bumukas ang link.</p>}
      <span className="sr-only" role="status" aria-live="polite">{state === "copied" ? `Link to ${name} copied. Ready to paste in your browser.` : ""}</span>
      {state === "failed" && (
        <div className="rounded-lg border border-warn bg-warn-soft p-2 text-sm" role="alert">
          <p className="font-semibold">Unable to copy automatically. Please select and copy the link below.</p>
          <input ref={field} readOnly value={url} aria-label={`Link to ${name}`} onFocus={(e) => e.currentTarget.select()}
            className="input mt-1 w-full font-mono text-xs" />
          <p className="mt-1 text-xs text-muted">Press and hold the link, choose Copy, then paste it in your browser (Chrome, Safari).</p>
        </div>
      )}
    </div>
  );
}
