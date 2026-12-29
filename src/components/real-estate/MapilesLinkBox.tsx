import { LINKS_MAX } from "@/lib/mapiles-link";
import { RE_PARTNER } from "@/lib/real-estate-partner";

const input = "input mt-1 min-h-12 w-full text-base";

/** Paste mapiles.ai property links: nothing is typed again. `ask`: the permission is not recorded yet. */
export function MapilesLinkBox({ action, link, ask, after, title = "Copy from mapiles.ai", children }: { action: (fd: FormData) => Promise<void>; link?: string; ask?: boolean; after: string; title?: string; children: React.ReactNode }) {
  return (
    <form action={action} className="card space-y-4 border-2 border-primary/30 p-4 sm:p-5" data-mapiles-box>
      <div>
        <h2 className="text-xl font-extrabold text-primary">{title}</h2>
        <p className="mt-1">Open the property on mapiles.ai, copy its link, and paste it here. The title, price, sizes, place, description and photos come with it, so there is nothing to type again. {after}</p>
        <p className="mt-2 text-[15px] text-muted">Use the agent&apos;s own link, the one that ends in <b>?ref=</b> and a number, so the property keeps that Mapiles agent&apos;s code.</p>
      </div>
      <label className="label block">mapiles.ai property link (up to {LINKS_MAX}, one on each line)
        <textarea name="link" rows={3} autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={20000} defaultValue={link} placeholder="https://mapiles.ai/properties/...?ref=12345678" className={input} />
      </label>
      {ask && (
        <fieldset className="space-y-3 rounded-xl bg-warn-soft p-4">
          <legend className="sr-only">Permission from Mapiles</legend>
          <p><b>One time only.</b> mapiles.ai&apos;s rules say its pages can&apos;t be copied without permission. Record it here once.</p>
          <label className="flex min-h-11 items-start gap-3"><input type="checkbox" name="copy_ok" required className="mt-1 h-5 w-5 shrink-0" /><span>{RE_PARTNER} gave FLAME PH permission in writing to copy its properties and photos from mapiles.ai.</span></label>
          <label className="label block">Who at Mapiles gave it<input name="copy_by" required minLength={3} maxLength={120} className={input} /></label>
        </fieldset>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{children}</div>
    </form>
  );
}
