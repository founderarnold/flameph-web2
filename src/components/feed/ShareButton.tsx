"use client";
import { useEffect, useRef, useState } from "react";
import { recordPostShare } from "@/app/account/feed-actions";
import { checkPoints } from "@/components/points/PointsPop";

/**
 * Share a post: the phone's share sheet (Messenger, Viber, SMS…) where there is one; otherwise a short list of chat apps
 * (Messenger, Viber, WhatsApp, Telegram, Facebook, email) and "Copy link".
 * text: a note saying the post comes from FLAME PH, its kind and who posted it (share-message.ts); for an investor/funder post
 * it carries the short warning and the link to the full reminder. It travels with the link and is copied with it.
 * rich: the author's own signed link, whose chat preview shows the post's first words and photo (share-link-server.ts).
 * postId: the post, so a share (share sheet, a chat app or Copy link) earns reward points (0061). Saved in the background.
 */
export function ShareButton({ path, title, text, rich = false, postId }: { path: string; title: string; text?: string; rich?: boolean; postId?: string }) {
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setUrl(`${window.location.origin}${path}`), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const full = text ? `${text}\n\n${url}` : url;
  const shared = () => { if (postId) void recordPostShare(postId).then(checkPoints, () => {}); };
  const share = async () => {
    setMsg("");
    if (typeof navigator.share === "function") {
      try { await navigator.share(text ? { title, text, url } : { title, url }); shared(); return; } catch (e) {
        // The member closed the share sheet: nothing to do. Any other failure: show the list instead.
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    setOpen((o) => !o);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(full);
      shared();
      setMsg(rich ? "Link copied with a note. The chat will show a preview of your post." : "Link copied, with a note saying it is a FLAME PH post and what kind. Only FLAME PH members can open it.");
    } catch {
      setMsg("Could not copy. Press and hold the link in your address bar to copy it.");
    }
    setOpen(false);
  };

  const enc = encodeURIComponent(url);
  const encFull = encodeURIComponent(full);
  const fbAppId = process.env.NEXT_PUBLIC_FB_APP_ID;
  const apps = [
    { label: "Messenger", href: fbAppId ? `https://www.facebook.com/dialog/send?app_id=${fbAppId}&link=${enc}&redirect_uri=${enc}` : `fb-messenger://share/?link=${enc}` },
    { label: "Viber", href: `viber://forward?text=${encFull}` },
    { label: "WhatsApp", href: `https://wa.me/?text=${encFull}` },
    { label: "Telegram", href: `https://t.me/share/url?url=${enc}${text ? `&text=${encodeURIComponent(text)}` : ""}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc}` },
    { label: "Email", href: `mailto:?subject=${encodeURIComponent(title)}&body=${encFull}` },
  ];

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={share} className="btn btn-ghost min-h-11 w-full flex-col gap-0 px-1 text-xs" aria-label={`Share: ${title}`} aria-expanded={open} aria-haspopup="dialog">
        <span aria-hidden className="text-base leading-none">↗</span><span aria-hidden>Share</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Share this post" data-post="share-menu" className="absolute right-0 bottom-full z-20 mb-1 w-64 rounded-xl border border-line bg-bg p-2 shadow-lg">
          <p className="px-1 pb-2 text-xs text-muted">{rich ? "Your post's first words and photo show in the chat preview." : "The chat shows a FLAME PH card with the kind of post. Members log in to read it."}</p>
          <div className="grid grid-cols-2 gap-1">
            {apps.map((a) => (
              <a key={a.label} href={a.href} target={a.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" onClick={() => { shared(); setOpen(false); }}
                className="btn btn-outline min-h-11 px-2 text-sm">{a.label}</a>
            ))}
          </div>
          <button type="button" onClick={copy} className="btn btn-primary mt-1 min-h-11 w-full text-sm">Copy link and note</button>
        </div>
      )}
      <span role="status" aria-live="polite" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg bg-fg p-2 text-xs text-bg shadow empty:hidden">{msg}</span>
    </div>
  );
}
