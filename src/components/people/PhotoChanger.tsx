"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import { saveAvatar, saveCover } from "@/app/account/onboarding-actions";
import { shrinkPhoto } from "@/lib/photo-resize";

const TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * One tap to add or replace the profile photo or the cover photo, right where it shows (owner ask, 22 Dec 2026): the
 * camera button on the member's own business card, like on Facebook. Photos are shrunk and saved as JPEG first.
 */
export function PhotoChanger({ kind, userId, has, className = "", compact = false }: { kind: "avatar" | "cover"; userId: string; has: boolean; className?: string; compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const what = kind === "avatar" ? "profile photo" : "cover photo";
  const label = busy ? "Saving…" : `${has ? "Change" : "Add"} ${what}`;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.type && !TYPES.includes(file.type)) return setMsg({ ok: false, text: "Please choose a JPG, PNG or WebP photo." });
    if (file.size > 15 * 1024 * 1024) return setMsg({ ok: false, text: "Photo too large (max 15 MB)." });
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true); setMsg(null);
    const blob = kind === "avatar" ? await shrinkPhoto(file, 1080, 1080) : await shrinkPhoto(file, 1920, 1080);
    if (blob.size > 5 * 1024 * 1024) { setBusy(false); return setMsg({ ok: false, text: "Photo too large (max 5 MB). Try a smaller one." }); }
    const jpeg = blob.type === "image/jpeg";
    const ext = jpeg ? "jpg" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/${kind}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("media").upload(path, blob, { contentType: jpeg ? "image/jpeg" : file.type, upsert: false });
    if (error) { setBusy(false); return setMsg({ ok: false, text: "Upload failed. Please check your connection and try again." }); }
    const res = await (kind === "avatar" ? saveAvatar(path) : saveCover(path)).catch(() => ({ ok: false, missing: false }));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: "missing" in res && res.missing ? "Cover photos open after FLAME PH finishes a small database update." : "That didn't save. Please try again in a moment." });
    setMsg({ ok: true, text: kind === "avatar" ? "Photo saved." : "Cover photo saved." });
    router.refresh();
  }

  return (
    <div className={className}>
      <label className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-white/95 px-3 text-sm font-semibold text-fg shadow-md ring-1 ring-black/10 hover:bg-white ${busy ? "pointer-events-none opacity-70" : ""}`}
        title={label}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
        </svg>
        <span className={compact ? "sr-only" : ""}>{label}</span>
        <input type="file" accept="image/*" className="sr-only" onChange={onFile} disabled={busy} />
      </label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-1 rounded bg-white/95 px-2 py-0.5 text-xs font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
