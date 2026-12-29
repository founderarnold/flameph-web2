const n = (v: string | undefined) => Math.max(0, Math.floor(Number(v)) || 0);

/** What happened to several mapiles.ai links sent at once. Nothing when no links were sent. */
export function SentNotice({ live, waiting, no }: { live?: string; waiting?: string; no?: string }) {
  const [a, b, c] = [n(live), n(waiting), n(no)];
  if (!a && !b && !c) return null;
  const said = [a && `${a} on the website and ready for your storefront.`, b && `${b} waiting for a check.`, c && `${c} could not be used: the link is wrong, or the property is no longer available.`].filter(Boolean).join(" ");
  return <p role="status" className={`rounded-xl px-4 py-3 font-semibold ${a || b ? "bg-ok-soft" : "bg-warn-soft"}`} data-sent>{said}</p>;
}
