"use client";
import { useState } from "react";

const TOTAL_MAX = 4 * 1024 * 1024; // the website refuses bigger uploads

/**
 * Photos for a property. Each photo is made smaller on the phone (1600 pixels on the long side, saved as JPG) before
 * upload, and shown first. Making it again also drops the hidden location a phone saves inside a photo; the server does
 * the same for every photo.
 */
export function PropertyPhotosInput({ room }: { room: number }) {
  const [previews, setPreviews] = useState<string[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = [...(input.files ?? [])];
    previews.forEach((u) => URL.revokeObjectURL(u));
    setPreviews([]); setNote(null);
    if (!files.length) return;
    if (files.length > room) { input.value = ""; setNote({ ok: false, text: `You can add ${room} more. Please choose fewer photos.` }); return; }
    setNote({ ok: true, text: "Making the photos smaller…" });
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(await smaller(f));
    const total = [...dt.files].reduce((n, f) => n + f.size, 0);
    if (total > TOTAL_MAX) { input.value = ""; setNote({ ok: false, text: "These photos are too big together. Please add them a few at a time." }); return; }
    input.files = dt.files;
    setPreviews([...dt.files].map((f) => URL.createObjectURL(f)));
    setNote({ ok: true, text: `${dt.files.length === 1 ? "1 photo" : `${dt.files.length} photos`} ready. Press Save to upload.` });
  }

  return (
    <div>
      <label htmlFor="property-photos" className="label">Add photos (up to {room} more)</label>
      <input id="property-photos" name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={onChange} className="mt-1 block min-h-11 w-full text-sm" aria-describedby="property-photos-note" />
      <p id="property-photos-note" role="status" className={`mt-1 text-sm ${note ? (note.ok ? "text-ok" : "font-semibold text-danger") : "text-muted"}`}>{note?.text ?? "Use only photos that Mapiles Realty has permission to post. No land titles, IDs or faces."}</p>
      {previews.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {previews.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <li key={u}><img src={u} alt={`New photo ${i + 1}`} className="aspect-[4/3] w-full rounded-lg border border-line object-cover" /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function smaller(f: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const g = c.getContext("2d");
    if (!g) return f;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.8));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : f;
  } catch {
    return f; // the phone can't read this photo type; the server checks it
  }
}
