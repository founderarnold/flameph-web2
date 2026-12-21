import { InvestorWarning } from "@/components/feed/InvestorWarning";
import { MEMBER_TYPES, type MemberType } from "@/lib/investor";

/**
 * The profile type choice, used on My profile and in the welcome steps. Works without JavaScript.
 * The investor warning sits under "Investor or funder" and opens as soon as that choice is ticked, before saving.
 */
export function ProfileTypePicker({ value, name = "member_type", idPrefix = "pt" }: { value: MemberType | null; name?: string; idPrefix?: string }) {
  return (
    <fieldset className="grid gap-2" aria-describedby={`${idPrefix}-hint`}>
      <legend className="sr-only">Profile type</legend>
      <p id={`${idPrefix}-hint`} className="text-sm text-muted">Pick the one that fits you best. You can change it anytime.</p>
      {(Object.keys(MEMBER_TYPES) as MemberType[]).map((t) => (
        <div key={t} className="group rounded-xl border border-line has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
          <label className="flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2.5">
            <input type="radio" name={name} value={t} defaultChecked={value === t} className="mt-1 size-5 shrink-0" />
            <span><span className="block font-semibold">{MEMBER_TYPES[t].label}</span><span className="block text-sm text-muted">{MEMBER_TYPES[t].help}</span></span>
          </label>
          {t === "investor_funder" && (
            <div className="hidden space-y-2 px-3 pb-3 group-has-[:checked]:block">
              <p className="text-sm">Investors and funders get the label &quot;Investor or funder&quot; on their name. Every post they make, and every reply under it, shows this warning. It can&apos;t be removed or hidden:</p>
              <InvestorWarning compact open />
              <p className="text-sm text-muted">FLAME PH has no way to pledge, invest, pay, subscribe or commit money to anyone. Any deal happens outside FLAME PH.</p>
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
