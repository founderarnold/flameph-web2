"use server";
import { redirect } from "next/navigation";
import { alertStaff } from "@/lib/alerts-server";
import { requireUser } from "@/lib/auth";
import { ASK_MAX } from "@/lib/property-referral";
import { createAdminClient } from "@/lib/supabase/server";

const HERE = "/account/referrals";

/** "I think this is wrong": one question per referral, on the member's own rows that were not recorded to them. */
export async function askToCheck(fd: FormData) {
  const { user } = await requireUser(HERE);
  const id = String(fd.get("referral") ?? "").slice(0, 40), ask = String(fd.get("ask") ?? "").trim().slice(0, ASK_MAX);
  if (!ask) return redirect(`${HERE}?err=empty`);
  const db = createAdminClient();
  if (!db || !/^[0-9a-f-]{36}$/i.test(id)) return redirect(`${HERE}?err=failed`);
  const now = new Date().toISOString();
  const { data, error } = await db.from("property_referrals").update({ ask, asked_at: now, updated_at: now })
    .eq("id", id).eq("referrer_id", user.id).neq("result", "counted").is("asked_at", null).select("id").maybeSingle();
  if (error || !data) return redirect(`${HERE}?err=failed`);
  await alertStaff({ title: "A partner asks you to check a referral", body: ask.slice(0, 200), url: "/admin/real-estate/referred", tag: `referral-ask-${id}` }, user.id);
  return redirect(`${HERE}?done=asked`);
}
