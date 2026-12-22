import { Skeleton } from "@/components/ui";
import { BackToList } from "@/components/people/BackToList";

// Shown the moment a member presses a link, while the next page is read (speed, owner 22 Dec 2026: before these, a tap
// looked like nothing happened until the whole page was ready, so members pressed again or pressed Back).

/** Any member page: a title and a few cards. */
export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-4" aria-busy="true">
      <Skeleton className="h-8 w-48" label="Loading" />
      <Skeleton className="h-4 w-72 max-w-full" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="card space-y-3 p-4">
          <div className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-full" /><Skeleton className="h-4 w-40" /></div>
          <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" />
        </div>
      ))}
    </div>
  );
}

/** A business card: the back link right away, then cover, round photo, name and buttons. */
export function CardSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-4" aria-busy="true">
      <BackToList />
      <section className="card overflow-hidden p-0">
        <div aria-hidden className="h-28 bg-gradient-to-r from-[#003289] via-[#00246b] to-[#c63d0c] opacity-60 sm:h-40" />
        <div className="space-y-3 px-4 pb-4 sm:px-6">
          <Skeleton className="-mt-14 h-32 w-32 rounded-full border-4 border-[var(--bg,#fff)] sm:-mt-16" label="Loading business card" />
          <Skeleton className="h-7 w-56 max-w-full" />
          <Skeleton className="h-4 w-40" />
          <div className="grid grid-cols-2 gap-2 sm:max-w-md"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-4"><Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
        <div className="card space-y-3 p-4"><Skeleton className="h-5 w-32" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-3/5" /></div>
      </div>
    </div>
  );
}

/** Friends: the title, tab chips and a grid of people. */
export function PeopleSkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-5" aria-busy="true">
      <Skeleton className="h-8 w-32" label="Loading Friends" />
      <div className="flex gap-2 overflow-hidden">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-24 shrink-0 rounded-full" />)}</div>
      <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <li key={i} className="card flex gap-3 p-3 sm:flex-col sm:p-0">
            <Skeleton className="h-[84px] w-[84px] shrink-0 rounded-full sm:aspect-square sm:h-auto sm:w-full sm:rounded-none" />
            <div className="flex-1 space-y-2 sm:p-3"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /><Skeleton className="h-11 w-full" /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}
