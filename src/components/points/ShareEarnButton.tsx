"use client";
import { useState } from "react";
import { getShareLink } from "@/app/account/share-actions";
import { ShareIcon } from "@/components/share/ShareAction";
import { ShareSheet } from "@/components/share/ShareSheet";
import { shareCaptions, type ShareSite } from "@/lib/share-earn";

type Offer = { id: string; title: string; business: string; blurb: string; site: ShareSite };

/**
 * "Ibahagi" for one Share and earn offer (0063). Tapping it asks the server for the member's own link (one reusable link
 * per offer; the first share of an offer each day counts toward the daily limit), then shows the honest preview with the
 * points disclosure in Taglish or English, inside the one share sheet of the site (components/share/ShareSheet).
 * `sticky`: on phones the button sits fixed above the bottom tabs, within thumb reach; from 768px it sits in the page.
 */
export function ShareEarnButton({ offer, sticky = false, label = "Ibahagi" }: { offer: Offer; sticky?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; cap: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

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

  const trigger = (
    <button type="button" onClick={start} className="btn btn-flame min-h-12 w-full text-base" aria-haspopup="dialog" data-share-earn-open>
      <ShareIcon />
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

      {open && (
        <ShareSheet heading="Ibahagi nang tapat" onClose={() => setOpen(false)}
          item={{ title: offer.title, url: link ?? "", captions: shareCaptions(offer) }}
          top={
            <>
              {usage && <p className="text-sm text-muted" data-share-usage>Na-share ngayong araw: <b className="tabular-nums text-fg">{usage.used} sa {usage.cap}</b> alok</p>}
              {busy && <p role="status" className="text-muted">Ginagawa ang link mo…</p>}
              {problem && <p role="alert" className="rounded-xl bg-warn-soft p-3 font-semibold">{problem}</p>}
            </>
          }
          note={
            <ul className="space-y-1 text-sm text-muted" aria-label="Bago ka mag-share">
              <li>• Isang beses lang bawat tao bawat linggo ang bilang ng bisita.</li>
              <li>• Dapat naka-sign in sa FLAME PH ang bibisita. Hindi kasama ang sarili mo, ang may-ari, at ang parehong phone.</li>
              <li>• Ipadala lang sa kakilala o grupong pumapayag. Walang spam.</li>
            </ul>
          } />
      )}
    </>
  );
}
