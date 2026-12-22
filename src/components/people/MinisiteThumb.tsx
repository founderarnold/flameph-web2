"use client";
import { useState } from "react";

/**
 * A preview picture of a member's mini website, shown before its Visit button (owner ask, 22 Dec 2026). It is the same
 * picture Facebook shows when the site is shared (www.flameph.org/business/{slug}/share, made by the Pages app), so it
 * costs nothing extra. Loads only when scrolled into view; if it cannot load, a plain FLAME PH tile shows instead.
 */
export function MinisiteThumb({ href, name }: { href: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <a href={href} target="_blank" rel="noopener" className="group block overflow-hidden rounded-xl border border-line bg-bg-soft" aria-label={`Preview of ${name}, opens the mini website`}>
      <div className="relative aspect-[1200/630] w-full bg-gradient-to-br from-[#003289] to-[#c63d0c]">
        {!failed && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${href}/share`} alt="" loading="lazy" decoding="async" onLoad={() => setLoaded(true)} onError={() => setFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 group-hover:scale-[1.02] ${loaded ? "opacity-100" : "opacity-0"}`} />
        )}
        {(!loaded || failed) && <span className="absolute inset-0 grid place-items-center px-4 text-center text-lg font-extrabold text-white">{name}</span>}
      </div>
    </a>
  );
}
