import { SubmitButton } from "@/components/SubmitButton";
import { RE_PARTNER } from "@/lib/real-estate-partner";

const input = "input mt-1 min-h-12 w-full text-base";

/** Paste one mapiles.ai property link: its details and photos are copied into a draft. `ask`: the permission is not recorded yet. */
export function MapilesLinkBox({ action, link, ask, after }: { action: (fd: FormData) => Promise<void>; link?: string; ask?: boolean; after: string }) {
  return (
    <form action={action} className="card space-y-4 border-2 border-primary/30 p-4 sm:p-5" data-mapiles-box>
      <div>
        <h2 className="text-xl font-extrabold text-primary">Copy from mapiles.ai</h2>
        <p className="mt-1">Open the property on mapiles.ai, copy its link, and paste it here. The title, price, sizes, place, description and up to 8 photos are filled in for you. {after}</p>
        <p className="mt-2 text-[15px] text-muted">Use the agent&apos;s own link, the one that ends in <b>?ref=</b> and a number, so the property keeps that Mapiles agent&apos;s code.</p>
      </div>
      <label className="label block">mapiles.ai property link
        <input name="link" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={2000} defaultValue={link} placeholder="https://mapiles.ai/properties/...?ref=12345678" className={input} />
      </label>
      {ask && (
        <fieldset className="space-y-3 rounded-xl bg-warn-soft p-4">
          <legend className="sr-only">Permission from Mapiles</legend>
          <p><b>One time only.</b> mapiles.ai&apos;s rules say its pages can&apos;t be copied without permission. Record it here once.</p>
          <label className="flex min-h-11 items-start gap-3"><input type="checkbox" name="copy_ok" required className="mt-1 h-5 w-5 shrink-0" /><span>{RE_PARTNER} gave FLAME PH permission in writing to copy its properties and photos from mapiles.ai.</span></label>
          <label className="label block">Who at Mapiles gave it<input name="copy_by" required minLength={3} maxLength={120} className={input} /></label>
        </fieldset>
      )}
      <SubmitButton pendingText="Copying details and photos…" className="btn btn-primary min-h-12 w-full sm:w-auto">Copy details and photos</SubmitButton>
    </form>
  );
}
