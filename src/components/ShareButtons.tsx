import { ShareAction } from "@/components/share/ShareAction";

/** "Share this page" at the end of public pages and business profiles. Opens the one share sheet. */
export function ShareButtons({ path, title }: { path: string; title: string }) {
  return (
    <div className="max-w-xs" data-page-share-button>
      <ShareAction path={path} title={title} label="Share this page" heading="Share this page" captions={[{ lang: "own", text: `${title} · FLAME PH` }]} className="btn btn-outline min-h-12 w-full" />
    </div>
  );
}
