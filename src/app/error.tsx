"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { reportError } from "@/components/SiteMonitor";
import { isNetworkError, mayAutoReload } from "@/lib/network-error";

/**
 * Shown when a page fails to load. The error is reported (anonymously) so the FLAME PH team sees it on Admin → Release.
 * When the phone only lost the connection while the page was downloading (16 Dec 2026, signed-in Home), the page loads
 * itself again as soon as the phone is back online, at most twice a minute, so members don't get stuck on this screen.
 * The same happens when a page opened before an update goes live can't find the old version's pieces (17 Dec 2026).
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const network = isNetworkError(error);
  const [reloading, setReloading] = useState(false);
  useEffect(() => { reportError(error); }, [error]);
  useEffect(() => {
    if (!network) return;
    let store: Storage | null = null;
    try { store = window.sessionStorage; } catch { store = null; }
    const reload = () => {
      if (!mayAutoReload(store, window.location.pathname)) return;
      setReloading(true);
      window.setTimeout(() => window.location.reload(), 600);
    };
    if (navigator.onLine) { reload(); return; }
    window.addEventListener("online", reload, { once: true });
    return () => window.removeEventListener("online", reload);
  }, [network]);
  if (network) {
    return (
      <section className="container-x py-12" data-error="network">
        <div className="card mx-auto max-w-md space-y-3 p-6 text-center" role="status">
          <h1 className="text-2xl font-extrabold text-primary">{reloading ? "Reloading…" : "Connection lost"}</h1>
          <p className="text-muted">The page didn&apos;t finish loading, because the connection dropped or the website was just updated. {reloading ? "Loading it again now." : "It will load again by itself when you're back online."} <span lang="fil">Naputol ang koneksyon; awtomatiko itong maglo-load ulit.</span></p>
          <div className="flex flex-wrap justify-center gap-2">
            <button onClick={() => window.location.reload()} className="btn btn-primary min-h-11">Load again</button>
            <Link href="/" className="btn btn-outline min-h-11">Go to Home</Link>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="container-x py-12">
      <div className="card mx-auto max-w-md space-y-3 p-6 text-center">
        <h1 className="text-2xl font-extrabold text-primary">Something went wrong</h1>
        <p className="text-muted">This page didn&apos;t load properly. Please try again. Nagka-problema ang page na ito; pakisubukan ulit.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={reset} className="btn btn-primary min-h-11">Try again</button>
          <Link href="/" className="btn btn-outline min-h-11">Go to Home</Link>
        </div>
      </div>
    </section>
  );
}
