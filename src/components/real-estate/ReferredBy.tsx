"use client";
import { useEffect } from "react";
import { forgetReferrer, noticeReferrer, useReferrer } from "./useReferrer";

/**
 * Whose link brought this visitor. `strip` is the one line under the real estate tabs; `form` stands right above the
 * send button and says exactly what the partner will see, with a way to say no. `question` is for the question form, where
 * the partner gets the question and the contact details so they can answer (tellPoster).
 */
export function ReferredBy({ as }: { as: "strip" | "form" | "question" }) {
  const r = useReferrer();
  useEffect(() => { noticeReferrer(); }, []);
  if (!r) return null;
  if (as === "strip") {
    return (
      <p className="border-b border-line bg-primary-soft text-sm" data-shared-by><span className="container-x block py-2"><b>Shared by {r.name}</b>, {r.title.replace(/^Referral/, "referral")}.</span></p>
    );
  }
  return (
    <div className="rounded-xl bg-primary-soft px-4 py-3 text-[15px]" data-referred-by>
      {as === "question"
        ? <p><b>Your question goes to {r.name.replace(/\.$/, "")}.</b> They will see your name, contact details and question, so they can answer you.</p>
        : <p><b>Referred by {r.name.replace(/\.$/, "")}.</b> {r.name} will see your first name and the progress of your request, never your number, budget or messages.</p>}
      <button type="button" onClick={forgetReferrer} className="mt-1 min-h-11 text-left font-semibold text-primary underline">{as === "question" ? `Not from ${r.name}? Send it to the person who posted it` : `Not referred by ${r.name}? Remove`}</button>
    </div>
  );
}
