import Link from "next/link";

/** Stands where a members-only form will be. After signing up or logging in, the visitor comes back to `back`. */
export function SignInFirst({ id, title, back }: { id: string; title: string; back: string }) {
  const next = encodeURIComponent(back);
  return (
    <section aria-labelledby={`${id}-signin`} className="card space-y-4 border-2 border-flame p-5 sm:p-6">
      <h2 id={`${id}-signin`} className="text-xl font-extrabold">{title}</h2>
      <p className="text-[15px] leading-6"><strong>This form is for FLAME PH members.</strong> Sign up for free or log in, and the form opens for you right here.</p>
      <p className="text-sm text-muted" lang="fil">Mag-sign up nang libre o mag-log in para mabuksan ang form.</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href={`/join?next=${next}`} className="btn btn-flame w-full sm:w-auto">Sign up free</Link>
        <Link href={`/login?next=${next}`} className="btn btn-outline w-full sm:w-auto">Log in</Link>
      </div>
    </section>
  );
}
