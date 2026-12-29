import Link from "next/link";

/** Previous, next and a few page numbers. Fits the smallest phones. */
export function ListPager({ at, pages, href }: { at: number; pages: number; href: (page: number) => string }) {
  if (pages < 2) return null;
  const near = [...new Set([1, at - 1, at, at + 1, pages])].filter((n) => n >= 1 && n <= pages);
  const step = "btn btn-outline min-h-12 px-3 sm:px-5";
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-2 sm:justify-center" data-pager>
      {at > 1 ? <Link href={href(at - 1)} rel="prev" className={step}>Back</Link> : <span className={`${step} invisible`} aria-hidden>Back</span>}
      <ul className="flex items-center gap-1">{near.map((n, i) => (
        <li key={n} className="flex items-center gap-1">{i > 0 && n - near[i - 1] > 1 && <span aria-hidden className="text-muted">…</span>}
          <Link href={href(n)} aria-label={`Page ${n}`} aria-current={n === at ? "page" : undefined} className={`grid h-11 min-w-10 place-items-center rounded-lg px-2 font-bold ${n === at ? "bg-primary text-white" : "text-primary hover:bg-primary-soft"} ${n !== at && n !== 1 && n !== pages ? "max-sm:hidden" : ""}`}>{n}</Link></li>
      ))}</ul>
      {at < pages ? <Link href={href(at + 1)} rel="next" className={step}>Next</Link> : <span className={`${step} invisible`} aria-hidden>Next</span>}
    </nav>
  );
}
