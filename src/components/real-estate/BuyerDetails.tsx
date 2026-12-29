"use client";
import { SubmissionForm } from "@/components/SubmissionForm";
import { buyerForm } from "@/lib/buyer-form";
import { forgetReferrer, useReferrer } from "./useReferrer";

/**
 * The buyer details form. The permission line names the partner whose link was opened, so the buyer knows who reads it.
 * `me`: the approved partner who has it open. Their own details are not filled in, because the form is about the buyer.
 */
export function BuyerDetails({ property, me, prefill, track }: { property?: string; me?: string; prefill?: Record<string, string>; track?: { href: string; label: string } }) {
  const from = useReferrer(), partner = me ? null : from;
  return (
    <>
      {partner && <p className="mb-4 rounded-xl bg-primary-soft px-4 py-3" data-buyer-for>Your answers go to <b>{partner.name.replace(/\.$/, "")}</b>, {partner.title.replace(/^Referral/, "referral")}.
        <button type="button" onClick={forgetReferrer} className="block min-h-11 font-semibold text-primary underline">Not {partner.name}? Send to our team only</button></p>}
      <SubmissionForm def={buyerForm(me ?? partner?.name, Boolean(me))} context={property ? { property } : undefined} prefill={me ? undefined : prefill} track={track} />
    </>
  );
}
