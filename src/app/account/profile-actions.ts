"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { readProfileForm } from "@/lib/member-profile";

/** Saves the "Business profile and digital ID" section of My profile (0065). */
export async function saveBusinessProfile(fd: FormData) {
  const { supabase, user } = await requireUser("/account/profile");
  const { row, bad } = readProfileForm((k) => fd.get(k), (k) => fd.getAll(k));
  if (bad.length) redirect(`/account/profile?bp_error=${bad[0]}#business-profile`);
  // id_show_website/facebook use the member's own link, or their business listing's link when they left it empty.
  const { data: biz } = await supabase.from("businesses").select("website_url, facebook_url").eq("owner_id", user.id).order("created_at").limit(1).maybeSingle();
  const update = {
    ...row,
    id_show_website: fd.get("id_show_website") === "on" && Boolean(row.website_url || biz?.website_url),
    id_show_facebook: fd.get("id_show_facebook") === "on" && Boolean(row.facebook_url || biz?.facebook_url),
  };
  const { error } = await supabase.from("profiles").update(update).eq("id", user.id);
  if (error) redirect(`/account/profile?bp_error=${/column|schema/i.test(error.message) ? "unavailable" : "failed"}#business-profile`);
  revalidatePath("/account/profile");
  revalidatePath("/account");
  revalidatePath(`/card/${user.id}`);
  redirect("/account/profile?bp_done=1#business-profile");
}
