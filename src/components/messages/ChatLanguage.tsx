"use client";
// FLAME PH Chat, Phase 6: chat words in the member's chat language (English, Taglish or Bisaya), the language picker,
// and the opt-in "Translate" button for one message in a business chat. Same behaviour on MarketplacePH, Manager's
// Pizza and NegosyoDepot.

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { CHAT_LANG_COOKIE, CHAT_LANGS, languageName, type ChatLang } from "@/lib/chat-translate";

type T = (key: string, vars?: Record<string, string | number>) => string;
const Ctx = createContext<{ lang: ChatLang; t: T }>({ lang: "en", t: (k) => k });

/**
 * Gives chat screens their words. `words` is one language's list, sent by the server (src/lib/chat-words-server.ts),
 * so a phone downloads only the language it shows.
 */
export function ChatWordsProvider({ lang, words, children }: { lang: ChatLang; words: Record<string, string>; children: React.ReactNode }) {
  const value = useMemo(() => {
    const t: T = (key, vars) => {
      let s = words[key] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
      return s;
    };
    return { lang, t };
  }, [lang, words]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useChatT = () => useContext(Ctx);

/** Keeps the chat language on this device for a year (all four sites read the same cookie name). */
function saveChatLang(l: ChatLang) {
  document.cookie = `${CHAT_LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
}

/** The member's yes to translation, kept on this device only. "always" = don't ask again in business chats. */
export const TRANSLATE_CONSENT_KEY = "flame_chat_translate_consent";
const readConsent = () => { try { return localStorage.getItem(TRANSLATE_CONSENT_KEY) === "always"; } catch { return false; } };

/** English / Taglish / Bisaya for chat screens. The page reloads its words; messages are never changed. */
export function ChatLangPicker({ translate, className = "" }: { translate?: boolean; className?: string }) {
  const { lang, t } = useChatT();
  const router = useRouter();
  const [now, setNow] = useState(lang);
  const pick = (l: ChatLang) => { setNow(l); saveChatLang(l); router.refresh(); };
  return (
    <details className={`card px-3 text-sm ${className}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 font-semibold">
        <span><span aria-hidden>🌐</span> {t("chat.lang_label")}: {t(`chat.lang_${now}`)}</span>
        <span aria-hidden className="text-muted">▾</span>
      </summary>
      <div className="space-y-2 pb-3">
        <div role="group" aria-label={t("chat.lang_label")} className="grid grid-cols-3 gap-1 rounded-xl bg-bg-soft p-1">
          {CHAT_LANGS.map((l) => (
            <button key={l} type="button" aria-pressed={now === l} onClick={() => pick(l)}
              className={`min-h-12 rounded-lg px-2 font-semibold ${now === l ? "bg-primary text-primary-fg" : "hover:bg-bg"}`}>
              {t(`chat.lang_${l}`)}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">{t("chat.lang_hint")}</p>
        {translate && <p className="text-xs text-muted">{t("chat.translate_note")}</p>}
      </div>
    </details>
  );
}

type View =
  | { s: "idle" } | { s: "ask" } | { s: "busy" }
  | { s: "done"; text: string; from: string | null }
  | { s: "note"; key: string };

const NOTE: Record<string, string> = {
  same: "chat.translate_same", unsafe: "chat.translate_unsafe", off: "chat.translate_off", limit: "chat.translate_limit",
  too_long: "chat.translate_too_long",
};

/**
 * "Translate" under someone else's message in a business chat. The first time, it says what is sent and asks;
 * nothing leaves the phone until the member taps yes. The original stays as it is; the translation shows below it.
 */
export function TranslateButton({ messageId, site = "FLAME PH", endpoint = "/api/messages/translate", align = "start" }: {
  messageId: string; site?: string; endpoint?: string; align?: "start" | "end";
}) {
  const { lang, t } = useChatT();
  const [view, setView] = useState<View>({ s: "idle" });
  const [always, setAlways] = useState(false);
  useEffect(() => { setAlways(readConsent()); }, []);
  // A new chat language: offer the button again rather than keep a translation into the old language.
  useEffect(() => { setView({ s: "idle" }); }, [lang]);

  const run = async () => {
    setView({ s: "busy" });
    try {
      const r = await fetch(endpoint, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: messageId, target: lang, consent: true }),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; text?: string; from?: string | null; same?: boolean; code?: string } | null;
      if (j?.ok && j.same) return setView({ s: "note", key: NOTE.same });
      if (j?.ok && typeof j.text === "string") return setView({ s: "done", text: j.text, from: j.from ?? null });
      setView({ s: "note", key: NOTE[j?.code ?? ""] ?? "chat.translate_failed" });
    } catch {
      setView({ s: "note", key: "chat.translate_failed" });
    }
  };
  const tap = () => (always || readConsent() ? void run() : setView({ s: "ask" }));
  const allowAlways = () => { try { localStorage.setItem(TRANSLATE_CONSENT_KEY, "always"); } catch { /* private mode */ } setAlways(true); void run(); };
  const forget = () => { try { localStorage.removeItem(TRANSLATE_CONSENT_KEY); } catch { /* private mode */ } setAlways(false); setView({ s: "note", key: "chat.consent_forgotten" }); };

  const box = "mt-1 w-full max-w-sm rounded-2xl border border-line bg-bg p-3 text-left text-sm";
  if (view.s === "ask") {
    return (
      <section role="dialog" aria-label={t("chat.consent_title")} className={box}>
        <h3 className="font-bold">{t("chat.consent_title")}</h3>
        <p className="mt-1">{t("chat.consent_body", { site })}</p>
        <p className="mt-1 text-xs text-muted">{t("chat.consent_google")}</p>
        <div className="mt-2 grid gap-2">
          <button type="button" onClick={() => void run()} className="btn btn-primary min-h-12 w-full">{t("chat.consent_once")}</button>
          <button type="button" onClick={allowAlways} className="btn btn-outline min-h-12 w-full">{t("chat.consent_always")}</button>
          <button type="button" onClick={() => setView({ s: "idle" })} className="min-h-12 w-full font-semibold text-muted underline">{t("chat.consent_cancel")}</button>
        </div>
      </section>
    );
  }
  if (view.s === "done") {
    return (
      <div className={box} lang={lang === "fil" ? "fil" : lang}>
        <p className="text-xs font-semibold text-muted">{t("chat.translated_from", { lang: languageName(view.from) })}</p>
        <p className="mt-1 whitespace-pre-wrap break-words">{view.text}</p>
        <div className="flex flex-wrap gap-x-3">
          <button type="button" onClick={() => setView({ s: "idle" })} className="min-h-12 text-xs font-semibold text-primary underline">{t("chat.translation_hide")}</button>
          {always && <button type="button" onClick={forget} className="min-h-12 text-xs text-muted underline">{t("chat.consent_forget")}</button>}
        </div>
      </div>
    );
  }
  return (
    <div className={`flex flex-wrap items-center gap-x-2 ${align === "end" ? "justify-end" : ""}`} aria-live="polite">
      {view.s === "note" && <span className="max-w-xs text-xs text-muted">{t(view.key)}</span>}
      <button type="button" onClick={tap} disabled={view.s === "busy"} aria-label={t("chat.translate_label")}
        className="inline-flex min-h-12 items-center gap-1 rounded-full px-2 text-xs font-semibold text-primary underline disabled:no-underline disabled:opacity-70">
        <span aria-hidden>🌐</span>{view.s === "busy" ? t("chat.translating") : t("chat.translate")}
      </button>
    </div>
  );
}
