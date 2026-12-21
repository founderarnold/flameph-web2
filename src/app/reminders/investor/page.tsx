import Link from "next/link";
import { FixedNotice } from "@/components/LegalPage";
import { PageHero, Section } from "@/components/ui";
import { meta } from "@/lib/meta";
import { INVESTOR_REMINDER_PATH, INVESTOR_SHORT_EN, INVESTOR_WARNING_EN, INVESTOR_WARNING_TL } from "@/lib/legal-text";
import { REGISTRATION_LABEL_MEANING, REGISTRATION_LABEL_MEANING_TL } from "@/lib/investor";

export const metadata = meta("Reminder for investor and funder posts", INVESTOR_SHORT_EN, INVESTOR_REMINDER_PATH);

/** The full investor/funder warning on its own public page. "Read the full reminder" on a post, shared links and emails point here. */
export default function Page() {
  return (
    <>
      <PageHero title="Reminder for investor and funder posts" fil="Paalala sa mga post ng investor at funder" path={INVESTOR_REMINDER_PATH} share={false}
        intro="FLAME PH shows this on every post that offers or asks for investment, funding or loans, and on every reply to it." />
      <Section>
        <article className="prose-flame max-w-3xl">
          <h2>English</h2>
          <FixedNotice><p>{INVESTOR_WARNING_EN}</p></FixedNotice>
          <h2 lang="fil">Filipino</h2>
          <FixedNotice><p lang="fil">{INVESTOR_WARNING_TL}</p></FixedNotice>
          <h2>About the &quot;registration seen&quot; label</h2>
          <p>{REGISTRATION_LABEL_MEANING}</p>
          <p lang="fil">{REGISTRATION_LABEL_MEANING_TL}</p>
          <p>Read the rules for these posts in the <Link href="/membership/terms#investor-posts">Community Guidelines, section 5</Link>.</p>
        </article>
      </Section>
    </>
  );
}
