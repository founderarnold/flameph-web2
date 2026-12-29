"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { BOOTCAMP_KEY, BOOTCAMP_PATH } from "@/lib/real-estate-bootcamp";

/** Saves the finished bootcamp once, the same way as every other Academy course. */
export async function finishBootcamp() {
  const { supabase, user } = await requireUser(BOOTCAMP_PATH);
  const { error } = await supabase.from("member_milestones").upsert({ user_id: user.id, key: BOOTCAMP_KEY }, { onConflict: "user_id,key", ignoreDuplicates: true });
  if (error) redirect(`${BOOTCAMP_PATH}?error=1`);
  revalidatePath("/m/academy");
  revalidatePath("/account/rewards");
  redirect(BOOTCAMP_PATH);
}
