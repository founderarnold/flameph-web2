"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { askAboutRequest } from "@/app/account/message-actions";
import { MSG_ERRORS } from "@/lib/messages";
import { QUESTION_MAX } from "@/lib/properties";

/** Ask the team about one application or request. The reference number is added by itself; the answer comes to Messages. */
export function AskTeam({ section, id, quick }: { section: string; id: string; quick: string[] }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const sendId = useRef(""), box = useRef<HTMLTextAreaElement>(null), router = useRouter();
  const change = (v: string) => { setText(v); setError(""); sendId.current = ""; };
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) { setError(MSG_ERRORS.empty); box.current?.focus(); return; }
    setBusy(true); setError("");
    sendId.current ||= crypto.randomUUID(); // the same message sent twice by a weak signal is saved once
    try {
      const r = await askAboutRequest(section, id, text, sendId.current);
      if (r.ok) { router.push(`/messages/${r.chat}`); return; }
      setError(MSG_ERRORS[r.code] ?? MSG_ERRORS.failed);
    } catch { setError(navigator.onLine === false ? "You seem to be offline. Please try again when you are back online." : MSG_ERRORS.failed); }
    setBusy(false);
  }
  return (
    <details className="mt-3 rounded-xl border border-line px-4" data-ask-team>
      <summary className="flex min-h-12 cursor-pointer items-center font-bold text-primary">Message the team</summary>
      <form onSubmit={send} className="pb-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quick questions">{quick.map((q) => <button key={q} type="button" onClick={() => { change(q); box.current?.focus(); }} className="min-h-11 rounded-full border border-line bg-bg px-4 text-left text-[15px] font-semibold text-primary hover:border-primary">{q}</button>)}</div>
        <label className="label mt-3 block">Your message<textarea ref={box} value={text} onChange={(e) => change(e.target.value)} rows={3} maxLength={QUESTION_MAX} className="input mt-1 text-base font-normal" /></label>
        {error && <p role="alert" className="mt-2 font-semibold text-danger">{error}</p>}
        <button disabled={busy} className="btn btn-primary mt-3 min-h-12 w-full sm:w-auto">{busy ? "Sending…" : "Send in chat"}</button>
        <p className="mt-2 text-sm text-muted">The answer comes to your FLAME PH Messages.</p>
      </form>
    </details>
  );
}
