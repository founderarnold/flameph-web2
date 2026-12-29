"use client";
import Link from "next/link";
import { SAVED_PATH } from "@/lib/property-saved";
import { toggleSaved, useSaved } from "./useSaved";

const Heart = ({ on }: { on: boolean }) => <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 20.5S3.5 15.4 3.5 9.2A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.5 2.8c0 6.2-8.5 11.3-8.5 11.3z" /></svg>;

/** The heart. On a card it sits on the photo; on the property page it is a full button. */
export function SaveProperty({ code, title, on }: { code: string; title: string; on: "card" | "page" }) {
  const saved = useSaved()?.includes(code) ?? false;
  return on === "card" ? (
    <button type="button" aria-pressed={saved} aria-label={`Save ${title}`} onClick={() => toggleSaved(code)} data-save={code}
      className={`absolute right-2 top-2 z-10 grid h-11 w-11 place-items-center rounded-full bg-white shadow ${saved ? "text-flame-strong" : "text-primary"}`}><Heart on={saved} /></button>
  ) : (
    <div className="flex flex-wrap items-center gap-x-4">
      <button type="button" aria-pressed={saved} onClick={() => toggleSaved(code)} data-save={code} className={`inline-flex min-h-11 items-center gap-2 font-bold ${saved ? "text-flame-strong" : "text-primary"}`}><Heart on={saved} />{saved ? "Saved" : "Save this property"}</button>
      {saved && <Link href={SAVED_PATH} className="inline-flex min-h-11 items-center font-bold text-primary underline">See saved and compare</Link>}
    </div>
  );
}

export function SavedLink() {
  const n = useSaved()?.length ?? 0;
  return <Link href={SAVED_PATH} className="inline-flex min-h-11 items-center gap-2 font-bold text-primary underline" data-saved-link><Heart on={n > 0} />Saved{n ? ` (${n})` : ""}</Link>;
}
