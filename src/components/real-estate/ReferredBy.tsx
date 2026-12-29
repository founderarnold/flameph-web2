"use client";
import { useEffect } from "react";
import { forgetReferrer, noticeReferrer, useReferrer } from "./useReferrer";

/**
 * Whose link brought this visitor. `strip` is the one line under the real estate tabs; `form` stands right above the
 * send button and says exactly what the partner will see, with a way to say no.
 */
export function ReferredBy({ as }: { as: "strip" | "form" }) {
  const r = useReferrer();
  useEffect(() => { noticeReferrer(); }, []);
  if (!r) return null;
  if (as === "strip") {
    return (
      <p className="border-b border-line bg-primary-soft text-sm" data-shared-by><span className="container-x block py-2"><b>Shared by {r.name}</b>, {r.title.replace(/^(Accredited|Referral)/, (m) => m.toLowerCase())}. Not a licensed real estate broker or salesperson.</span></p>
    );
  }
  return (
    <div className="rounded-xl bg-primary-soft px-4 py-3 text-[15px]" data-referred-by>
      <p><b>Referred by {r.name.replace(/\.$/, "")}.</b> {r.name} will see your first name and the progress of your request, never your number, budget or messages.</p>
      <button type="button" onClick={forgetReferrer} className="mt-1 min-h-11 font-semibold text-primary underline">Not referred by {r.name}? Remove</button>
    </div>
  );
}
