"use client";
import { useEffect, useRef, useState } from "react";
import { ID_H, ID_W } from "@/components/id/DigitalIdCard";

/** Shrinks the credit-card-sized ID (drawn at 1012 × 638) to fit the space it has, on any screen from 320px up. */
export function IdFrame({ children, label }: { children: React.ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.34);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / ID_W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, []);
  return (
    <figure ref={box} aria-label={label} className="relative w-full min-w-0 max-w-full overflow-hidden rounded-[3.4%/5.3%] shadow-[0_10px_30px_rgba(11,34,99,0.25)]"
      style={{ aspectRatio: `${ID_W} / ${ID_H}` }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: ID_W, height: ID_H, transform: `scale(${scale})` }}>{children}</div>
    </figure>
  );
}
