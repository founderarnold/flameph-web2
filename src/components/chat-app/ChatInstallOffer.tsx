"use client";
// Phase 7 Step 12: install offer for FLAME PH CHAT. Rules in src/lib/chat-install.ts.
import { useEffect, useState } from "react";
import { INSTALL_READY, clearInstallPrompt, deviceKind, isStandalone, justInstalled, savedInstallPrompt } from "@/lib/install-prompt";
import { INSTALL_OFFER_KEY, INSTALL_WORDS, installOfferKind, type OfferKind } from "@/lib/chat-install";

const seen = () => { try { return localStorage.getItem(INSTALL_OFFER_KEY) === "shown"; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(INSTALL_OFFER_KEY, "shown"); } catch { /* private mode: just don't show */ } };

/** The one-time card at the top of chat.flameph.org (`always` = the Settings copy, which stays). */
export function ChatInstallOffer({ always = false }: { always?: boolean }) {
  const [kind, setKind] = useState<OfferKind>(null);
  const [done, setDone] = useState(false);
  const [closed, setClosed] = useState(false); // "Not now" or the install box answered: gone for good on this page

  useEffect(() => {
    let showing = false; // once it shows on this page, it stays until closed (the "shown" flag is for next time)
    const read = () => {
      if (justInstalled()) { setKind(null); setDone(true); return; }
      const k = installOfferKind({ device: deviceKind(), standalone: isStandalone(), seen: always || showing ? false : seen(), hasPrompt: !!savedInstallPrompt(), installed: false });
      setKind(k);
      if (k && !showing && !always) timer = window.setTimeout(markSeen, 3000); // seen once it stayed 3 s on screen
      if (k) showing = true;
    };
    let timer = 0;
    read();
    window.addEventListener(INSTALL_READY, read);
    return () => { window.removeEventListener(INSTALL_READY, read); window.clearTimeout(timer); };
  }, [always]);

  if (closed && !always) return null;
  if (done) return always ? <p role="status" data-install-done className="text-sm text-muted">{INSTALL_WORDS.done}</p> : null;
  if (!kind) return always ? <p className="text-sm text-muted" data-install-none>Already installed, or this browser can&apos;t install apps. On iPhone use Safari; on Android use Chrome.</p> : null;

  const install = async () => {
    markSeen();
    const e = savedInstallPrompt();
    if (!e) return;
    await e.prompt();
    const { outcome } = await e.userChoice;
    clearInstallPrompt();
    if (outcome === "accepted") setDone(true); else setClosed(true);
  };

  return (
    <section data-install-offer={kind} aria-labelledby="install-offer-h"
      className={always ? "" : "mb-3 flex items-start gap-3 rounded-2xl border border-line bg-bg-soft p-3"}>
      {!always && <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-flame text-xl text-white">🔥</span>}
      <div className="min-w-0 flex-1">
        <h2 id="install-offer-h" className="font-semibold">{INSTALL_WORDS.title}</h2>
        <p className="mt-0.5 text-sm text-muted">{INSTALL_WORDS.why}</p>
        {kind === "iphone-safari" && <p className="mt-1 text-sm">{INSTALL_WORDS.iphoneSafari}</p>}
        {kind === "iphone-other" && <p className="mt-1 text-sm">{INSTALL_WORDS.iphoneOther}</p>}
        {kind === "inapp" && <p className="mt-1 text-sm">{INSTALL_WORDS.inapp}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {kind === "prompt" && (
            <button type="button" data-install-button onClick={() => void install()} className="min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-white">
              {INSTALL_WORDS.button}
            </button>
          )}
          {!always && (
            <button type="button" data-install-later onClick={() => { markSeen(); setClosed(true); }} className="min-h-11 rounded-full border border-line px-4 text-sm font-semibold">
              {INSTALL_WORDS.later}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
