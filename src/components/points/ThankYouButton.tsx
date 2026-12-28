"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { sendThanks } from "@/app/account/message-actions";
import { MSG_ERRORS } from "@/lib/messages";

/** One tap sends the ready thank-you to a friend who joined. Once sent it stays sent, and links to the chat instead. */
export function ThankYouButton({ id, name, chat }: { id: string; name: string; chat: string | null }) {
  const [sent, setSent] = useState(chat);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = () => start(async () => {
    setError(null);
    const r = await sendThanks(id).catch(() => ({ ok: false as const, code: "failed" }));
    if (r.ok) setSent(r.chat); else setError(MSG_ERRORS[r.code] ?? MSG_ERRORS.failed);
  });
  return (
    <div className="w-full sm:w-auto" data-thanks={sent ? "sent" : "ready"}>
      <div role="status">
        {sent && (
          <p className="flex min-h-11 flex-wrap items-center gap-x-3 font-semibold text-ok">Thank you sent ✓
            <Link href={`/messages/${sent}`} aria-label={`Open chat with ${name}`} className="inline-flex min-h-11 items-center text-primary underline">Open chat</Link>
          </p>
        )}
      </div>
      {!sent && <button type="button" onClick={send} disabled={busy} aria-label={`Send thank you message to ${name}`} className="btn btn-outline min-h-11 w-full sm:w-auto">{busy ? "Sending…" : "Send thank you message"}</button>}
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-danger sm:max-w-xs">{error}</p>}
    </div>
  );
}
