"use client";

/**
 * A form whose save returns the address to show next, opened as a full page. Use it when a save comes back to its own
 * page under a loading.tsx: there, Next.js 15.5 can stay on "Saving…" for good although the save went through, both
 * after redirect() and after router.push() (measured 29 Dec 2026: 21 and 9 of 30 saves; 0 of 30 without loading.tsx).
 */
export function GoForm({ action, children, className }: { action: (fd: FormData) => Promise<string>; children: React.ReactNode; className?: string }) {
  return (
    <form className={className} action={async (fd) => {
      window.location.assign(await action(fd));
      // The button keeps saying "Saving…" until the new page is here, so nobody presses it twice.
      await new Promise((done) => setTimeout(done, 8000));
    }}>{children}</form>
  );
}
