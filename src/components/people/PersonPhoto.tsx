"use client";
import { useEffect, useRef, useState } from "react";
import { Initials } from "@/components/ui";

/**
 * A member's photo: their own photo, business logo or sign-in photo (0064), or coloured initials when there is none or
 * the picture fails to load (a sign-in photo link can expire). `square` is the big photo on top of a Friends card.
 */
export function PersonPhoto({ name, src, size = 40, square = false, className = "" }: { name: string; src?: string | null; size?: number; square?: boolean; className?: string }) {
  const [broken, setBroken] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // A picture that failed before the page's JavaScript loaded never fires onError: check once after loading.
  useEffect(() => { const el = img.current; if (el && el.complete && el.naturalWidth === 0) setBroken(true); }, [src]);
  if (square) {
    return src && !broken ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img ref={img} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`aspect-square w-full bg-bg-warm object-cover ${className}`} />
    ) : (
      <span aria-hidden className={`grid aspect-square w-full place-items-center ${className}`} style={{ background: "var(--bg-warm, #fff7ef)" }}>
        <Initials name={name} size={Math.max(48, Math.round(size * 0.55))} />
      </span>
    );
  }
  if (!src || broken) return <Initials name={name} size={size} />;
  return (
    <span className={`ds-avatar ${className}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={img} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
    </span>
  );
}

/** Up to 3 small overlapping faces of mutual friends, like under a name on Facebook. */
export function MutualFaces({ faces }: { faces: { id: string; name: string; photo: string | null }[] }) {
  if (!faces.length) return null;
  return (
    <span aria-hidden className="flex -space-x-1.5">
      {faces.slice(0, 3).map((f) => <span key={f.id} className="rounded-full ring-2 ring-[var(--bg,#fff)]"><PersonPhoto name={f.name} src={f.photo} size={18} /></span>)}
    </span>
  );
}
