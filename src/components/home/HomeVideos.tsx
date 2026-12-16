import { FACEBOOK_REELS, YOUTUBE_CHANNEL, channelVideos } from "@/lib/flameph-videos";

const dateOf = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }) : "");

/**
 * "Featured FLAME PH Video Updates" on the signed-in Home (owner, 16 Dec 2026): the newest FLAME PH TV YouTube videos
 * (each opens on YouTube) and a card for the FLAME PH Facebook reels.
 */
export async function HomeVideos() {
  const videos = await channelVideos();
  const tile = "card flex h-full w-64 flex-col overflow-hidden hover:border-primary";
  return (
    <section aria-labelledby="home-videos-h" data-home="videos">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="home-videos-h" className="text-lg font-bold">Featured FLAME PH Video Updates</h2>
        <a href={YOUTUBE_CHANNEL} target="_blank" rel="noopener" className="shrink-0 text-sm font-semibold text-primary underline">YouTube ↗</a>
      </div>
      <p className="text-sm text-muted">From FLAME PH TV on YouTube and FLAME PH on Facebook</p>
      <ul className="-mx-4 mt-2 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {videos.map((v) => (
          <li key={v.id} className="shrink-0 snap-start">
            <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener" data-video={v.id} className={tile}>
              <span className="relative block aspect-video bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                <span aria-hidden className="absolute inset-0 grid place-items-center">
                  <span className="grid h-11 w-16 place-items-center rounded-xl bg-[#ff0000] text-white shadow-lg">▶</span>
                </span>
              </span>
              <span className="flex flex-1 flex-col p-3">
                <span className="line-clamp-2 font-bold leading-snug">{v.title}</span>
                <span className="mt-auto pt-1 text-xs text-muted">FLAME PH TV · {dateOf(v.published)}</span>
              </span>
            </a>
          </li>
        ))}
        {videos.length === 0 && (
          <li className="shrink-0 snap-start">
            <a href={YOUTUBE_CHANNEL} target="_blank" rel="noopener" data-video="channel" className={tile}>
              <span className="grid aspect-video place-items-center bg-gradient-to-br from-[#ff0000] to-[#b80000] text-white">
                <span className="text-center"><span aria-hidden className="block text-4xl">▶</span><span className="mt-1 block text-lg font-extrabold">FLAME PH TV</span></span>
              </span>
              <span className="flex flex-1 flex-col p-3">
                <span className="font-bold leading-snug">Watch the latest on YouTube</span>
                <span className="mt-1 text-sm text-muted">Business tips, events and member stories.</span>
              </span>
            </a>
          </li>
        )}
        <li className="shrink-0 snap-start">
          <a href={FACEBOOK_REELS} target="_blank" rel="noopener" data-video="facebook-reels" className={tile}>
            <span className="grid aspect-video place-items-center bg-gradient-to-br from-[#1877f2] to-[#0a4fb5] text-white">
              <span className="text-center"><span aria-hidden className="block text-4xl">🎬</span><span className="mt-1 block text-lg font-extrabold">FLAME PH Reels</span></span>
            </span>
            <span className="flex flex-1 flex-col p-3">
              <span className="font-bold leading-snug">Watch our reels on Facebook</span>
              <span className="mt-1 text-sm text-muted">Short videos from the Federation of MSMEs page.</span>
            </span>
          </a>
        </li>
      </ul>
    </section>
  );
}

export function HomeVideosSkeleton() {
  return (
    <section aria-label="Featured FLAME PH Video Updates, loading" className="space-y-2">
      <div className="h-6 w-64 animate-pulse rounded bg-bg-soft" />
      <div className="flex gap-3 overflow-hidden">{[0, 1].map((i) => <div key={i} className="h-52 w-64 shrink-0 animate-pulse rounded-2xl bg-bg-soft" />)}</div>
    </section>
  );
}
