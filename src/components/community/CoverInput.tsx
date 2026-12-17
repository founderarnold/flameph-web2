"use client";
import { useState } from "react";
import { COVER } from "@/lib/communities";

/**
 * Cover picture for a community card (Phase 6, 0056). In the phone, the photo is cut to the card's wide 3 : 1 shape
 * (from the middle) and made 1200 x 400 pixels as a JPG, about 100 to 200 KB, before it is sent. A preview shows how it
 * will look. Without JavaScript it is a plain file picker and the server still checks the type and the 4 MB limit.
 */
export function CoverInput({ name = "cover" }: { name?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const f = input.files?.[0];
    setNote(null); setPreview(null);
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const want = COVER.width / COVER.height;
      // The biggest 3 : 1 piece from the middle of the photo.
      const sw = Math.min(bmp.width, bmp.height * want), sh = sw / want;
      const c = document.createElement("canvas");
      c.width = Math.min(COVER.width, Math.round(sw)); c.height = Math.round(c.width / want);
      const g = c.getContext("2d");
      if (!g) throw new Error("no canvas");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.8));
      if (!blob) throw new Error("no blob");
      const small = new File([blob], "cover.jpg", { type: "image/jpeg" });
      const dt = new DataTransfer(); dt.items.add(small); input.files = dt.files;
      setPreview(URL.createObjectURL(blob));
      setNote({ ok: true, text: `Cut to the card's wide shape and made smaller: ${kb(f.size)} → ${kb(small.size)}.` });
    } catch {
      if (f.size > 4 * 1024 * 1024) { input.value = ""; setNote({ ok: false, text: "This picture is over 4 MB. Please choose a smaller one." }); }
      else setNote({ ok: true, text: "This picture will be sent as it is. The website shows its middle part." });
    }
  }

  return (
    <div>
      <input id={`${name}-file`} name={name} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={onChange}
        className="mt-1 block min-h-11 w-full text-sm" aria-describedby={`${name}-note`} />
      <p id={`${name}-note`} role="status" className={`mt-1 text-xs ${note ? (note.ok ? "text-ok" : "font-semibold text-danger") : "text-muted"}`}>
        {note ? note.text : "A wide photo works best (for example a group photo or event banner). It is cut to a 3 : 1 strip on your phone."}
      </p>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Preview of the new cover" className="mt-2 aspect-[3/1] w-full max-w-md rounded-xl border border-line object-cover" />
      )}
    </div>
  );
}
