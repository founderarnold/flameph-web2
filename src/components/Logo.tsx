import Image from "next/image";
import Link from "next/link";

export function Logo({ className = "", height = 44, priority = false, link = true }: { className?: string; height?: number; priority?: boolean; link?: boolean }) {
  const width = Math.round(height * 2.983);
  const img = (
    <Image
      src="/brand/flameph-logo.png"
      alt="FLAME PH — Founders and Leaders Advancing MSME Ecosystem in the Philippines"
      width={width}
      height={height}
      priority={priority}
      sizes={`${width}px`}
      className={className}
    />
  );
  return link ? <Link prefetch={false} href="/" aria-label="FLAME PH home" className="inline-flex min-h-11 shrink-0 items-center">{img}</Link> : img;
}
