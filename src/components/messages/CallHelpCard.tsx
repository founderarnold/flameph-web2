"use client";
import { useEffect, useRef, useState } from "react";
import {
  chatLink, helpDevice, helpT, isInAppBrowser, micSteps, openInBrowserHref,
  type CallBlock, type CallHelpLang, type HelpDevice,
} from "@/lib/call-help";

/**
 * Phase 7 Step 9: the help card when a call can't start here. Three kinds, each with its own help:
 * the browser can't do calls (open in Chrome or Safari, copy the link, the app's "Open in browser" menu),
 * the microphone was refused (how to allow it), or no internet (try again). Always "Continue messaging".
 * Nothing here redirects by itself, and the copied link is only this chat's address.
 */
export function CallHelpCard({ block, conversationId, lang: startLang, onRetry, onClose }: {
  block: CallBlock; conversationId: string; lang: CallHelpLang; onRetry: () => void; onClose: () => void;
}) {
  const [lang, setLang] = useState<CallHelpLang>(startLang);
  const [copied, setCopied] = useState<"no" | "yes" | "manual">("no");
  const [where, setWhere] = useState<{ device: HelpDevice; inApp: boolean; link: string } | null>(null);
  const linkRef = useRef<HTMLInputElement | null>(null);
  const t = helpT(lang);

  useEffect(() => {
    setWhere({ device: helpDevice(navigator.userAgent, navigator.maxTouchPoints), inApp: isInAppBrowser(navigator.userAgent), link: chatLink(window.location.origin, conversationId) });
  }, [conversationId]);

  const copy = async () => {
    if (!where) return;
    try { await navigator.clipboard.writeText(where.link); setCopied("yes"); }
    catch { linkRef.current?.select(); setCopied("manual"); }
  };
  const keepMessaging = () => {
    onClose();
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-chat-composer] textarea")?.focus(), 50);
  };

  const big = "btn min-h-12 w-full text-base";
  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/40 sm:items-center" onClick={keepMessaging}>
      <div role="dialog" aria-modal="true" aria-labelledby="call-help-title" data-call-help={block} lang={lang === "fil" ? "fil" : "en"}
        onClick={(e) => e.stopPropagation()}
        className="card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-b-2xl">
        <div className="flex items-start gap-3">
          <span aria-hidden className="text-3xl">{block === "no_connection" ? "📶" : block === "mic_denied" ? "🎙️" : "📞"}</span>
          <h2 id="call-help-title" className="min-w-0 flex-1 text-lg font-bold leading-snug">{t(`title.${block}`)}</h2>
          <button type="button" onClick={() => setLang(lang === "en" ? "fil" : "en")} data-help-lang
            className="min-h-11 shrink-0 rounded-full border border-line px-3 text-sm font-semibold text-primary">{t("lang")}</button>
        </div>
        <p className="mt-3 text-base">{t(`lead.${block}`)}</p>

        {block === "cant_call" && where && (
          <div className="mt-4 space-y-3">
            <a href={openInBrowserHref(where.device, where.link)} target={where.device === "other" ? "_blank" : undefined} rel="noopener"
              data-help="open" className={`${big} btn-primary`}>{t("open")}</a>
            <label htmlFor="call-help-link" className="sr-only">Chat link</label>
            <input id="call-help-link" ref={linkRef} readOnly value={where.link} onFocus={(e) => e.currentTarget.select()}
              className="input min-h-12 w-full text-[16px]" data-help="link" />
            <button type="button" onClick={() => void copy()} data-help="copy" className={`${big} btn-outline`}>
              {copied === "yes" ? `✅ ${t("copied")}` : t("copy")}
            </button>
            {copied === "manual" && <p className="text-sm text-muted">{t("copy_manual")}</p>}
            <p className="sr-only" aria-live="polite">{copied === "yes" ? t("copied") : ""}</p>
            <div className="rounded-xl bg-soft p-3" data-help="menu-steps">
              <p className="font-semibold">{t("messenger_title")}</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                <li>{t("messenger.1")}</li><li>{t("messenger.2")}</li><li>{t("messenger.3")}</li>
              </ol>
            </div>
            <p className="text-xs text-muted">{t("safe")}</p>
          </div>
        )}

        {block === "mic_denied" && where && (
          <ol className="mt-3 list-decimal space-y-1 rounded-xl bg-soft p-3 pl-8 text-sm" data-help="mic-steps">
            {micSteps(where.device).map((k) => <li key={k}>{t(k)}</li>)}
          </ol>
        )}

        <div className="mt-4 grid gap-2">
          {block !== "cant_call" && (
            <button type="button" onClick={() => { onClose(); onRetry(); }} data-help="retry" className={`${big} btn-primary`}>{t("retry")}</button>
          )}
          <button type="button" onClick={keepMessaging} data-help="keep" className={`${big} btn-outline`}>{t("keep")}</button>
        </div>
      </div>
    </div>
  );
}
