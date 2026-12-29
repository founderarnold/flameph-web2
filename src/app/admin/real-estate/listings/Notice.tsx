import { PROPERTY_PROBLEMS } from "@/lib/properties";

const DONE: Record<string, string> = {
  posted: "It is on the website now, with the details and photos from mapiles.ai.", already: "This property is already on flameph.org. This is it.", copied: "Copied. This is a draft, so visitors can't see it yet. Check the details below, then put it on the website.", added: "Saved as a draft. Visitors can't see it yet.", saved: "Saved.", live: "It is on the website now.", closed: "Marked as no longer available.",
  hidden: "Hidden from the website.", checked: "Marked as checked today.", partner: "Broker details saved.", auto_off: "Automatic posting is off. The properties already on the website stay there.",
};
export function Notice({ done, err }: { done?: string; err?: string }) {
  if (err) return <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 font-semibold">{PROPERTY_PROBLEMS[err] ?? PROPERTY_PROBLEMS.failed}</p>;
  return done && DONE[done] ? <p role="status" className="rounded-xl bg-ok-soft px-4 py-3 font-semibold text-ok">{DONE[done]}</p> : null;
}
