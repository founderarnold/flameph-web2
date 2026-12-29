"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { askAboutProperty } from "@/app/account/message-actions";
import { MSG_ERRORS } from "@/lib/messages";
import { forgetReferrer, useReferrer } from "./useReferrer";
import { TEAM_ERRORS } from "@/lib/team-inbox";
import { QUESTION_MAX, REPORT_START, propertyPath, quickQuestions, type Offer } from "@/lib/properties";

/**
 * Ask about a property without leaving its page. Quick questions fill the box and nothing is sent until the person
 * presses Send. What they typed stays on their phone until it is sent, so joining or logging in first doesn't lose it.
 */
export function InquireInChat({ code, offer, signedIn, answers, formHref, mine }: { code: string; offer: Offer; signedIn: boolean; answers: { name: string; title: string }; formHref: string; mine: boolean }) {
  const key = `flameph-property-question:${code}`;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const sendId = useRef("");
  const router = useRouter();
  const referrer = useReferrer();

  useEffect(() => { try { setText(localStorage.getItem(key) ?? ""); } catch { /* private window */ } }, [key]);
  const change = (v: string) => {
    setText(v); setError(""); sendId.current = "";
    try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch { /* private window */ }
  };
  const fill = (q: string) => {
    change(q);
    const el = box.current;
    if (el) { el.focus(); requestAnimationFrame(() => el.setSelectionRange(q.length, q.length)); }
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) { setError(MSG_ERRORS.empty); box.current?.focus(); return; }
    setBusy(true); setError("");
    sendId.current ||= crypto.randomUUID(); // the same message sent twice by a weak signal is saved once
    try {
      const r = await askAboutProperty(code, text, sendId.current, referrer?.code);
      if (r.ok) {
        try { localStorage.removeItem(key); } catch { /* private window */ }
        router.push(`/messages/${r.chat}`);
        return;
      }
      setError(r.code === "own_business" ? "This property's questions come to you, so you can't ask here." : MSG_ERRORS[r.code] ?? TEAM_ERRORS[r.code] ?? MSG_ERRORS.failed);
    } catch {
      setError(navigator.onLine === false ? "You seem to be offline. Your question is saved on this device." : MSG_ERRORS.failed);
    }
    setBusy(false);
  }

  const to = referrer ?? answers;
  /** Without an account: carry the question to the short form, so it isn't typed twice. */
  const toForm = () => { try { if (text.trim()) localStorage.setItem(`flameph-draft:real-estate-question:${code}`, JSON.stringify({ question: text })); } catch { /* private window */ } };
  const next = encodeURIComponent(`${propertyPath(code)}#ask`);
  return (
    <form onSubmit={send} className="card p-4 sm:p-5" data-inquire>
      <h2 className="text-xl font-extrabold text-primary">Ask about this property</h2>
      <p className="mt-1 text-[15px]" data-answers>Your question goes straight to <b>{to.name.replace(/\.$/, "")}</b>{to.title && <>, {to.title.replace(/^Referral/, "referral")}</>}. The answer comes to your FLAME PH Messages.</p>
      {referrer && <button type="button" onClick={forgetReferrer} className="min-h-11 text-left text-[15px] font-semibold text-primary underline">Not from {referrer.name}? Ask {answers.name.replace(/\.$/, "")} instead</button>}
      {mine && !referrer && <p className="mt-2 rounded-xl bg-bg-soft p-3 text-[15px] font-semibold">You answer the questions about this property. They come to your Messages.</p>}
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick questions">
        {quickQuestions(offer).map((q) => (
          <button key={q} type="button" onClick={() => fill(q)} className="min-h-11 rounded-full border border-line bg-bg px-4 text-left text-[15px] font-semibold text-primary hover:border-primary">{q.endsWith(" ") ? "Is my business allowed here?" : q}</button>
        ))}
      </div>
      <label htmlFor="property-question" className="label mt-4">Your question</label>
      <textarea ref={box} id="property-question" value={text} onChange={(e) => change(e.target.value)} rows={3} maxLength={QUESTION_MAX} placeholder="Type your question here" className="input text-base" aria-describedby="property-question-note" />
      {error && <p role="alert" className="mt-2 font-semibold text-danger">{error}</p>}
      {signedIn ? (
        <button type="submit" disabled={busy} className="btn btn-primary mt-3 min-h-12 w-full">{busy ? "Sending…" : "Send in chat"}</button>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link href={`/join?next=${next}`} className="btn btn-primary min-h-12">Join free to send</Link>
          <Link href={`/login?next=${next}`} className="btn btn-outline min-h-12">Log in to send</Link>
        </div>
      )}
      <p id="property-question-note" className="mt-2 text-sm text-muted">{signedIn ? "Nothing is sent until you press Send." : "Your question stays on this device while you join or log in. Then you come back here to send it."}</p>
      {!signedIn && <Link href={formHref} onClick={toForm} className="flex min-h-11 items-center font-bold text-primary underline" data-no-account>Send it without an account</Link>}
      <button type="button" onClick={() => fill(REPORT_START)} className="mt-1 min-h-11 text-left text-[15px] font-semibold text-primary underline">Report a wrong or outdated detail</button>
    </form>
  );
}
