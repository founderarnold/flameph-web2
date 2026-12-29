"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { CAPTION_LABEL, copyText, isPhone, shareTargets, withLink, type Caption } from "@/lib/share-kit";

const LANG_KEY = "fp_share_lang";
const savedLang = () => { try { return localStorage.getItem(LANG_KEY); } catch { return null; } };

export type ShareItem = {
  /** What is shared, shown at the top and used as the email subject. */
  title: string;
  /** Full address. Empty while the page is still getting the member's own link. */
  url: string;
  /** Ready captions; the member picks one. None: only the link travels. */
  captions?: Caption[];
  /** The Create story page with this item already in it (properties). The member still checks it and presses Share story. */
  story?: string;
};

/**
 * The one share sheet of flameph.org: Share now (the phone's own list of apps), Copy, Messenger, Facebook, Viber, SMS,
 * more apps, and a QR code that can be saved as a picture. The same buttons in the same order on every page.
 * It slides up from below on phones and sits in the middle on bigger screens. Nothing is sent by itself, and "Copied"
 * shows only when copying really worked.
 * `top` and `note`: extra lines from the page (points used today, rules). `onShared`: the member picked a way to share.
 * Render it only while it is open; it closes itself through `onClose`.
 */
export function ShareSheet({ item, heading = "Share", top, note, onShared, onClose }: {
  item: ShareItem; heading?: string; top?: React.ReactNode; note?: React.ReactNode; onShared?: () => void; onClose: () => void;
}) {
  const { title, url, captions = [], story } = item;
  const [lang, setLang] = useState<string | null>(null);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [phone, setPhone] = useState(true);
  const [canShare, setCanShare] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    setPhone(isPhone(navigator.userAgent, navigator.maxTouchPoints));
    setCanShare(typeof navigator.share === "function");
    setLang(savedLang());
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const caption = captions.find((c) => c.lang === lang) ?? captions[0];
  const text = caption?.text;
  const say = (t: string, ok = true) => setStatus({ text: t, ok });
  const pick = (l: Caption["lang"]) => { setLang(l); setStatus(null); try { localStorage.setItem(LANG_KEY, l); } catch { /* private window */ } };

  const native = async () => {
    try {
      // The link goes beside the text, not inside it, so chat apps don't show it twice.
      await navigator.share(text ? { title, text, url } : { title, url });
      onShared?.(); say("Shared. Salamat!");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") say("Your phone could not open its share list. Use Copy or an app below.", false);
    }
  };
  const copy = async () => {
    if (await copyText(withLink(text, url))) { onShared?.(); say("Copied. Ready to paste."); }
    else say("Could not copy. Press and hold the text above, then choose Copy.", false);
  };
  const showQr = async () => {
    try { setQr(await qrPicture(url, title)); } catch { say("Could not make the QR code. Please try again.", false); }
  };

  const targets = url ? shareTargets({ url, text, title, phone, fbAppId: process.env.NEXT_PUBLIC_FB_APP_ID }) : [];
  const btn = "btn min-h-12 w-full px-2 text-[15px]";
  const app = (t: (typeof targets)[number]) => (
    <a key={t.key} href={t.href} data-share-to={t.key} target={t.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" onClick={() => onShared?.()} className={`${btn} btn-outline`}>{t.label}</a>
  );

  return (
    <dialog ref={dialog} aria-labelledby={titleId} data-share-sheet onClose={onClose}
      onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-card p-0 text-left text-base font-normal text-fg shadow-xl backdrop:bg-black/50 sm:m-auto sm:max-w-lg sm:rounded-2xl">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-card px-4 py-2">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-extrabold">{heading}</h2>
          <p className="truncate text-sm text-muted">{title}</p>
        </div>
        <button type="button" onClick={() => dialog.current?.close()} className="btn btn-ghost min-h-11 min-w-11 px-2" aria-label="Close">✕</button>
      </div>
      <div className="space-y-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {top}
        {url && (
          <>
            {captions.length > 1 && (
              <div role="group" aria-label="Caption language" className="grid grid-cols-2 gap-1 rounded-xl bg-bg-soft p-1">
                {captions.map((c) => (
                  <button key={c.lang} type="button" aria-pressed={c === caption} onClick={() => pick(c.lang)} data-share-lang={c.lang}
                    className={`min-h-11 rounded-lg text-sm font-bold ${c === caption ? "bg-card text-primary shadow-sm" : "text-muted"}`}>{CAPTION_LABEL[c.lang]}</button>
                ))}
              </div>
            )}
            <div className="rounded-xl border border-line bg-bg-soft p-3 text-[15px] [overflow-wrap:anywhere]" data-share-preview>
              {text && <p className="whitespace-pre-line">{text}</p>}
              <p className={`select-all font-semibold text-primary ${text ? "mt-2" : ""}`} data-share-url>{url}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {canShare && <button type="button" onClick={native} data-share-now className={`${btn} btn-primary col-span-2`}>Share now</button>}
              {/* The caption goes with the link, so a points note or a warning is never left behind. */}
              <button type="button" onClick={copy} data-share-copy-all className={`${btn} col-span-2 ${canShare ? "btn-outline" : "btn-primary"}`}>{text ? "Copy caption and link" : "Copy link"}</button>
              {story && <Link href={`${story}${caption ? `&lang=${caption.lang}` : ""}`} data-share-story onClick={() => onShared?.()} className={`${btn} btn-flame col-span-2`}>Share to my FLAME PH story</Link>}
              {targets.filter((t) => !t.more).map(app)}
            </div>
            <p role="status" aria-live="polite" className={`text-center font-semibold empty:hidden ${status?.ok ? "text-ok" : "text-danger"}`}>{status?.text}</p>
            <details>
              <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">More apps</summary>
              <div className="grid grid-cols-3 gap-2">{targets.filter((t) => t.more).map(app)}</div>
            </details>
            {qr ? (
              <div className="grid justify-items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt={`QR code for ${title}`} width={240} height={300} className="rounded-lg border border-line bg-white" />
                <a href={qr} download="flameph-qr.png" data-share-save-qr className={`${btn} btn-outline`}>Save QR picture</a>
              </div>
            ) : <button type="button" onClick={showQr} data-share-qr className={`${btn} btn-ghost`}>Show QR code</button>}
            {note}
          </>
        )}
      </div>
    </dialog>
  );
}

/** A small poster for printing or posting: the name, the QR code and the site. Made on the phone, never uploaded. */
async function qrPicture(url: string, title: string) {
  const QR = (await import("qrcode")).default;
  const code = document.createElement("canvas");
  await QR.toCanvas(code, url, { margin: 1, width: 640, errorCorrectionLevel: "M" });
  const c = document.createElement("canvas");
  c.width = 800; c.height = 1000;
  const g = c.getContext("2d");
  if (!g) return code.toDataURL("image/png");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 800, 1000);
  g.fillStyle = "#e8501a"; g.fillRect(0, 0, 800, 14);
  g.textAlign = "center"; g.fillStyle = "#003289"; g.font = "bold 46px sans-serif";
  const lines: string[] = [""];
  for (const w of title.split(/\s+/)) {
    const next = `${lines[lines.length - 1]} ${w}`.trim();
    if (g.measureText(next).width <= 700) lines[lines.length - 1] = next; else lines.push(w);
  }
  if (lines.length > 2) lines[1] = `${lines[1]}…`;
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, 400, 90 + i * 58, 720));
  g.drawImage(code, 80, 190, 640, 640);
  g.fillStyle = "#333"; g.font = "32px sans-serif"; g.fillText("Scan with your phone camera", 400, 890);
  g.fillStyle = "#003289"; g.font = "bold 32px sans-serif"; g.fillText("FLAME PH · www.flameph.org", 400, 945);
  return c.toDataURL("image/png");
}
