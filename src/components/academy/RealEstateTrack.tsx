import Image from "next/image";
import Link from "next/link";
import { BOOTCAMP_PATH, LESSONS, media, totalMinutes } from "@/lib/real-estate-bootcamp";

/** "Real Estate for MSMEs" inside FLAME PH Academy: the bootcamp for new partners. Same card for visitors and members. */
export function RealEstateTrack({ finished = false }: { finished?: boolean }) {
  return (
    <Link href={BOOTCAMP_PATH} className="card group flex flex-col overflow-hidden hover:border-primary sm:flex-row" data-real-estate-track>
      <Image src={`${media(LESSONS[0].slug)}.webp`} alt="" width={960} height={540} sizes="(min-width: 640px) 320px, 100vw" className="aspect-video w-full object-cover sm:w-80" />
      <span className="flex flex-1 flex-col p-4 sm:p-5">
        <span className="text-xl font-extrabold text-primary">Real Estate Bootcamp</span>
        <span className="mt-1 text-muted">For newly approved Marketing Associates, Sales Managers and affiliate marketers. {LESSONS.length} short videos, about {totalMinutes} minutes in all, with easy questions after each one. Free for signed-in members.</span>
        <span className="mt-3 font-bold text-primary underline">{finished ? "✓ Finished. Watch again" : "Open the bootcamp"}</span>
      </span>
    </Link>
  );
}
