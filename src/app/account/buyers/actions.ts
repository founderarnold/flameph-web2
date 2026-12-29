"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { openBuyer } from "@/lib/buyers-server";
import { createAdminClient } from "@/lib/supabase/server";

/** Deletes the private answers only. The request, its reference number and the referral stay. */
export async function deleteBuyer(fd: FormData) {
  const { user } = await requireUser("/account/buyers");
  const db = createAdminClient(), id = String(fd.get("buyer") ?? "").slice(0, 40);
  const b = db ? await openBuyer(db, id, user.id) : null;
  if (!db || !b) return redirect("/account/buyers");
  const { error } = await db.from("property_buyers").delete().eq("id", b.id);
  if (error) return redirect(`/account/buyers/${b.id}`);
  await db.from("audit_log").insert({ actor_id: user.id, action: "buyer_details_delete", table_name: "property_buyers", row_id: b.id, detail: { reference: b.reference } });
  return redirect("/account/buyers?deleted=1");
}
