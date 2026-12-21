"use client";
import { useActionState, useEffect, useState } from "react";
import { addComment, type FormState } from "@/app/account/feed-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { COMMENT_MAX } from "@/lib/feed-rules";
import { DONE_TEXT } from "@/lib/member-shell";
import { checkPoints } from "@/components/points/PointsPop";

/**
 * Write a comment. While it is sent, it shows under the form; once posted, the page refreshes in place with it (no new
 * address, no jump to the top, no blank screen on phones) and the box is cleared. On a problem the text stays and the
 * reason is shown.
 */
export function CommentForm({ postId, back, label = "Write a comment" }: { postId: string; back: string; label?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addComment, {});
  const [sending, setSending] = useState("");
  const id = `c-${postId}`;
  useEffect(() => { if (state.done === "commented") checkPoints(); }, [state.done, state.at]);
  return (
    <form action={action} onSubmit={(e) => setSending(String(new FormData(e.currentTarget).get("body") ?? "").trim())} className="mt-2">
      <input type="hidden" name="post_id" value={postId} />
      <input type="hidden" name="back" value={back} />
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="flex items-end gap-2">
        <textarea id={id} name="body" rows={1} maxLength={COMMENT_MAX} required placeholder={`${label}…`} defaultValue={state.values?.body}
          aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? `${id}-err` : undefined}
          className="input min-h-11 flex-1 resize-y py-2 text-[15px]" />
        <SubmitButton className="btn btn-primary min-h-11 px-4 text-sm" pendingText="Sending…">Send</SubmitButton>
      </div>
      {pending && sending && (
        <p aria-hidden className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-bg-soft p-3 text-[15px] opacity-60">{sending}</p>
      )}
      {!pending && state.done && <p key={state.at} role="status" className="mt-1 text-sm text-ok">{DONE_TEXT[state.done]}</p>}
      {state.error && <p id={`${id}-err`} role="alert" className="mt-1 text-sm text-danger">{state.error}</p>}
    </form>
  );
}
