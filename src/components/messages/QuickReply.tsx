"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sendMessageLive } from "@/app/account/message-actions";

/**
 * Phase 7 Step 10, quick inbox: reply to a chat right from the Messages list, without opening it. Same send as the
 * chat itself (sendMessageLive: the database checks who may write, blocks and switches), text only.
 */
export function QuickReply({ conversationId, name }: { conversationId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const box = useRef<HTMLInputElement | null>(null);
  const router = useRouter();
  const send = async () => {
    const body = text.trim();
    if (!body || state === "sending") return;
    setState("sending");
    const r = await sendMessageLive(conversationId, body, crypto.randomUUID()).catch(() => ({ ok: false as const, code: "failed" }));
    if (r.ok) { setText(""); setState("sent"); setOpen(false); router.refresh(); window.setTimeout(() => setState("idle"), 2500); }
    else setState("failed");
  };
  if (!open) {
    return (
      <button type="button" data-quick-reply-open onClick={() => { setOpen(true); window.setTimeout(() => box.current?.focus(), 30); }}
        aria-label={`Quick reply to ${name}`}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-xs font-semibold text-primary hover:bg-bg-soft">
        {state === "sent" ? "Sent ✓" : "Reply"}
      </button>
    );
  }
  return (
    <form data-quick-reply={conversationId} onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex basis-full items-center gap-2 px-4 pb-3">
      <label htmlFor={`qr-${conversationId}`} className="sr-only">Reply to {name}</label>
      <input id={`qr-${conversationId}`} ref={box} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000}
        placeholder={`Reply to ${name}`} className="input min-h-12 min-w-0 flex-1 text-[16px]" enterKeyHint="send" />
      <button type="submit" disabled={!text.trim() || state === "sending"} className="btn btn-primary min-h-12 px-4">{state === "sending" ? "…" : "Send"}</button>
      <button type="button" onClick={() => setOpen(false)} aria-label="Close quick reply" className="grid min-h-12 min-w-11 place-items-center text-muted">✕</button>
      {state === "failed" && <p role="alert" className="basis-full text-sm text-red-700">Not sent. Open the chat to try again.</p>}
    </form>
  );
}
