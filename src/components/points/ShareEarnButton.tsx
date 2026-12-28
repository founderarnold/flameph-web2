"use client";
import { useEffect, useId, useRef, useState } from "react";
import { getShareLink } from "@/app/account/share-actions";
import { shareMessage, type ShareSite } from "@/lib/share-earn";

type Offer = { id: string; title: string; business: string; blurb: string; site: ShareSite };

/**
 * "Ibahagi" for one Share and earn offer (0063). Tapping it asks the server for the member's own link (one reusable link
 * per offer; the first share of an offer each day counts toward the daily limit), then shows the honest preview with the
 * points disclosure, and the ways to send it: the phone's share sheet, copy, Messenger, Viber, SMS and a QR code.
 * Nothing is sent automatically. "Copied" shows only when copying really worked.
 * `sticky`: on phones the button sits fixed above the bottom tabs, within thumb reach; from 768px it sits in the page.
 */
export function ShareEarnButton({ offer, sticky = false, label = "Ibahagi" }: { offer: Offer; sticky?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; cap: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [mobile, setMobile] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => { setMobile(/android|iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1); }, []);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const start = async () => {
    setOpen(true);
    if (link || busy) return;
    setBusy(true); setProblem(null);
    try {
      const a = await getShareLink(offer.id);
      if (a.ok) { setLink(`${window.location.origin}/s/${a.token}`); setUsage({ used: a.used, cap: a.cap }); }
      else { setProblem(a.message); if (a.cap) setUsage({ used: a.used ?? 0, cap: a.cap }); }
    } catch { setProblem("Hindi natuloy. Subukan ulit."); }
    finally { setBusy(false); }
  };

  const about = { title: offer.title, business: offer.business, blurb: offer.blurb, site: offer.site };
  const text = link ? shareMessage(about, link) : "";
  const enc = encodeURIComponent(link ?? "");
  const native = async () => {
    if (!link) return;
    try {
      if (typeof navigator.share === "function") { await navigator.share({ title: offer.title, text: shareMessage(about), url: link }); setStatus("Naibahagi. Salamat!"); return; }
      await navigator.clipboard.writeText(text); setStatus("Copied. Ready to paste.");
    } catch (e) { if ((e as Error)?.name !== "AbortError") setStatus("Hindi ma-share ngayon. Subukan ang Copy."); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setStatus("Copied. Ready to paste."); }
    catch { setStatus("Hindi ma-copy. Pindutin nang matagal ang text sa itaas para i-copy."); }
  };
  const showQr = async () => {
    if (!link) return;
    const QR = (await import("qrcode")).default;
    setQr(await QR.toDataURL(link, { margin: 1, width: 240 }));
  };

  const btn = "btn min-h-12 w-full text-[15px]";
  const trigger = (
    <button type="button" onClick={start} className="btn btn-flame min-h-12 w-full text-base" aria-haspopup="dialog" data-share-earn-open>
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7M16 6l-4-4-4 4M12 2v14" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {label}
    </button>
  );

  return (
    <>
      {sticky ? (
        <>
          <div aria-hidden className="h-20 md:hidden" />
          <div className="fixed inset-x-0 bottom-[var(--bottom-bar)] z-30 border-t border-line bg-bg/95 px-3 py-2 backdrop-blur md:static md:z-auto md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none" data-share-sticky>
            <div className="mx-auto max-w-md md:max-w-xs">{trigger}</div>
          </div>
        </>
      ) : trigger}

      <dialog ref={dialog} aria-labelledby={titleId} onClose={() => setOpen(false)}
        className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-card p-0 text-fg shadow-xl backdrop:bg-black/50 sm:m-auto sm:max-w-lg sm:rounded-2xl">
        <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-line bg-card px-4 py-3">
          <h2 id={titleId} className="text-lg font-extrabold">Ibahagi nang tapat</h2>
          <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost min-h-11 min-w-11 px-2" aria-label="Isara">✕</button>
        </div>
        <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {usage && <p className="text-sm text-muted" data-share-usage>Na-share ngayong araw: <b className="tabular-nums text-fg">{usage.used} sa {usage.cap}</b> alok</p>}
          {busy && <p role="status" className="text-muted">Ginagawa ang link mo…</p>}
          {problem && <p role="alert" className="rounded-xl bg-warn-soft p-3 font-semibold">{problem}</p>}
          {link && (
            <>
              <div>
                <p className="text-sm font-bold uppercase text-muted">Ito ang makikita ng padadalhan mo</p>
                <p className="mt-1 whitespace-pre-line rounded-xl border border-line bg-bg-soft p-3 text-[15px] [overflow-wrap:anywhere]" data-share-preview>{text}</p>
              </div>
              <ul className="space-y-1 text-sm text-muted" aria-label="Bago ka mag-share">
                <li>• Isang beses lang bawat tao bawat linggo ang bilang ng bisita.</li>
                <li>• Dapat naka-sign in sa FLAME PH ang bibisita. Hindi kasama ang sarili mo, ang may-ari, at ang parehong phone.</li>
                <li>• Ipadala lang sa kakilala o grupong pumapayag. Walang spam.</li>
              </ul>
              <div className="grid gap-2">
                <button type="button" onClick={native} className={`${btn} btn-primary`}>I-share</button>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={copy} className={`${btn} btn-outline`}>Copy</button>
                  <a href={mobile ? `fb-messenger://share/?link=${enc}` : `https://www.facebook.com/sharer/sharer.php?u=${enc}`} target="_blank" rel="noopener" className={`${btn} btn-outline`}>{mobile ? "Messenger" : "Facebook"}</a>
                  <a href={`viber://forward?text=${encodeURIComponent(text)}`} className={`${btn} btn-outline`}>Viber</a>
                  <a href={`sms:?&body=${encodeURIComponent(text)}`} className={`${btn} btn-outline`}>SMS</a>
                </div>
                <button type="button" onClick={showQr} className={`${btn} btn-ghost`}>Ipakita ang QR code</button>
              </div>
              {qr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt={`QR code para sa ${offer.title}`} width={240} height={240} className="mx-auto rounded-lg border border-line bg-white p-2" />
              )}
              <p role="status" aria-live="polite" className="min-h-[1.5rem] text-center font-semibold text-ok">{status}</p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
