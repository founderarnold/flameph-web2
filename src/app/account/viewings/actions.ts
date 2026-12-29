"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PROPERTIES_PATH, manilaToday, propertyPath } from "@/lib/properties";
import { propertyByCode } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";
import { AHEAD_DAYS, OPEN_MAX, isMove, isPart, pickDay, pickTime } from "@/lib/viewings";
import { VIEWINGS_PATH, askForViewing, moveViewing } from "@/lib/viewings-server";

const s = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const WHY: Record<string, string> = {
  open: "You already asked to view this property. Open My viewings to see the answer.",
  many: `You have ${OPEN_MAX} viewings open. Finish or cancel one first.`,
  mobile: "Please check your mobile number. It should look like 0917 123 4567.",
  nobody: "This property's viewings come to you, so you can't book one here.",
  failed: "That did not save. Please try again.",
};

/** "Ask for this day" on a property page. Goes to My viewings when it is saved, else says what to fix. */
export async function bookViewing(_was: { error: string } | null, fd: FormData): Promise<{ error: string }> {
  const p = await propertyByCode(s(fd.get("property"), 12));
  const { user } = await requireUser(p ? `${propertyPath(p.code)}#viewing` : PROPERTIES_PATH);
  const db = createAdminClient();
  if (!p || p.status !== "live" || !db) return { error: "This property is no longer available." };
  const day = pickDay(s(fd.get("day"), 10), manilaToday()), part = fd.get("part");
  if (!day) return { error: `Please pick a day from tomorrow up to ${AHEAD_DAYS} days from now.` };
  if (!isPart(part)) return { error: "Please choose morning or afternoon." };
  if (fd.get("agreed") !== "yes") return { error: "Please tick the box, so the person who shows the property can contact you." };
  const r = await askForViewing(db, p, user.id, { day, part, mobile: s(fd.get("mobile"), 40), note: s(fd.get("note"), 600), by: s(fd.get("by"), 40) || undefined });
  if (r !== "ok") return { error: WHY[r] ?? WHY.failed };
  redirect(`${VIEWINGS_PATH}?ok=asked`);
}

/** Confirm, offer another day, say no, accept or cancel. The rules are in moveViewing(). */
export async function answerViewing(fd: FormData) {
  const { user } = await requireUser(VIEWINGS_PATH);
  const db = createAdminClient(), move = fd.get("move"), today = manilaToday();
  if (!db || !isMove(move)) return redirect(`${VIEWINGS_PATH}?err=failed`);
  const timed = move === "confirm" || move === "offer", at = pickTime(s(fd.get("at"), 5)), day = move === "offer" ? pickDay(s(fd.get("day"), 10), today, 0) : null;
  if (timed && !at) return redirect(`${VIEWINGS_PATH}?err=time`);
  if (move === "offer" && !day) return redirect(`${VIEWINGS_PATH}?err=day`);
  const r = await moveViewing(db, user.id, s(fd.get("viewing"), 40), move, { day, at, place: s(fd.get("place"), 600), say: s(fd.get("say"), 600) });
  redirect(`${VIEWINGS_PATH}?${r === "ok" ? `ok=${move}` : `err=${r}`}`);
}
