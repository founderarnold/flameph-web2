"use client";
// Admin > Chat launch > "Test video service" (Phase 7 Step 15 piece 2). One tap: our server asks Cloudflare to open one
// empty video session with the two settings. No camera, no microphone, nobody joins, and nothing turns on for members.
import { useState } from "react";
import { VIDEO_TEST_TEXT } from "@/lib/call-video";

type Answer = { ok: boolean; code?: string; status?: number | null };

export function VideoServiceTest() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Answer | null>(null);
  const run = async () => {
    setBusy(true); setRes(null);
    try {
      const r = await fetch("/api/admin/video-service-test", { method: "POST", cache: "no-store" });
      setRes(((await r.json().catch(() => null)) as Answer | null) ?? { ok: false, code: "odd_answer" });
    } catch { setRes({ ok: false, code: "no_answer" }); }
    setBusy(false);
  };
  const text = res ? (VIDEO_TEST_TEXT[(res.code ?? "odd_answer") as keyof typeof VIDEO_TEST_TEXT] ?? VIDEO_TEST_TEXT.odd_answer) : null;
  return (
    <div className="space-y-2" data-video-test>
      <button type="button" className="btn btn-outline min-h-12 w-full sm:w-auto" onClick={run} disabled={busy} aria-busy={busy}>
        {busy ? "Checking…" : "Test video service"}
      </button>
      {text && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${res?.ok ? "border-green-600/40 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-100" : "border-amber-600/40 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"}`}>
          {text}{!res?.ok && res?.status ? ` (Cloudflare answer: ${res.status})` : ""}
        </p>
      )}
    </div>
  );
}
