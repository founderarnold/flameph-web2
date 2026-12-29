"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { pickDate } from "@/lib/followups";
import { FOLLOW_PATH, addPerson, removePerson, saveFollowup } from "@/lib/followups-server";
import { manilaToday } from "@/lib/properties";
import { isPropertyPartner } from "@/lib/properties-server";
import { createAdminClient } from "@/lib/supabase/server";

const s = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

// Each action returns the address to show next (see GoForm), instead of redirecting back to its own page.
const back = (q: string) => `${FOLLOW_PATH}?${q}`;

async function partnerDb() {
  const { user } = await requireUser(FOLLOW_PATH);
  const db = createAdminClient();
  if (!db || !(await isPropertyPartner(db, user.id))) redirect(FOLLOW_PATH);
  return { db: db!, me: user.id };
}

/** The pressed button says when: a number of days, the date box (left empty, only the note is saved), "done", or "again" for a finished person. */
export async function setFollowup(fd: FormData): Promise<string> {
  const { db, me } = await partnerDb();
  const when = s(fd.get("when"), 10), today = manilaToday(), done = when === "done";
  const noteOnly = when === "date" && !s(fd.get("date"), 10);
  const next = noteOnly ? undefined : done ? null : when === "again" ? today : pickDate(when, fd.get("date"), today);
  if (!done && !noteOnly && !next) return back("err=date");
  const ok = await saveFollowup(db, me, fd.get("person"), { next, note: s(fd.get("note"), 1000), done });
  return back(ok ? `ok=${done ? "done" : "date"}${next ? `&on=${next}` : ""}` : "err=failed");
}

export async function writeDown(fd: FormData): Promise<string> {
  const { db, me } = await partnerDb();
  const typed = s(fd.get("date"), 10), next = typed ? pickDate("date", typed, manilaToday()) : null;
  if (typed && !next) return back("err=date");
  const r = await addPerson(db, me, { name: s(fd.get("person_name"), 200), mobile: s(fd.get("person_mobile"), 40), need: s(fd.get("need"), 400), next, agreed: fd.get("agreed") === "yes" });
  return back(r === "ok" ? "ok=added" : `err=${r}`);
}

export async function deletePerson(fd: FormData): Promise<string> {
  const { db, me } = await partnerDb();
  return back((await removePerson(db, me, fd.get("person"))) ? "ok=deleted" : "err=failed");
}
