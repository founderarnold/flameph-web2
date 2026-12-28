import { ShareAction } from "@/components/share/ShareAction";

/** A chat group's invite link: the address to select, and the one share sheet (which also copies it). */
export function CopyLink({ url }: { url: string }) {
  return (
    <div className="space-y-2">
      <p className="select-all rounded-xl border border-line bg-bg-soft p-3 text-[15px] [overflow-wrap:anywhere]">{url}</p>
      <ShareAction url={url} title="Join my group on FLAME PH" label="Share or copy the link" heading="Share the invite link" />
    </div>
  );
}
