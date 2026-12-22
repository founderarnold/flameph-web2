// Chat files (FLAME PH Chat, Phase 3, 0068): photos, PDFs and voice notes in a PRIVATE storage bucket.
// Path: <conversation id>/<member id>/<random id>.<ext>. The database checks the path, that the file is really stored,
// and that only the two members can open it (and nobody once the message is removed). Files open through short-lived
// signed links, never public ones.
import type { SupabaseClient } from "@supabase/supabase-js";

export const CHAT_BUCKET = "chat-media";
export const FILE_MAX = 10 * 1024 * 1024;
export const VOICE_MAX_SECONDS = 300;
export const PHOTO_MAX_SIDE = 1600;

export type AttachmentKind = "image" | "pdf" | "voice";
export type Attachment = { path: string; kind: AttachmentKind; name: string | null; size: number | null; seconds: number | null };

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heic",
  "application/pdf": "pdf",
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac",
};
/** The type the browser reports, without extras like ";codecs=opus". */
export const baseType = (t: string) => t.split(";")[0].trim().toLowerCase();
export const extFor = (type: string) => EXT[baseType(type)] ?? null;
export function kindFor(type: string): AttachmentKind | null {
  const t = baseType(type);
  if (!EXT[t]) return null;
  return t === "application/pdf" ? "pdf" : t.startsWith("audio/") ? "voice" : "image";
}

/** The text saved with a file that has no caption, so previews, alerts, reports and search still say what it is. */
export function attachmentLabel(kind: AttachmentKind, name?: string | null, seconds?: number | null): string {
  if (kind === "image") return "📷 Photo";
  if (kind === "voice") return `🎤 Voice note${seconds ? ` (${clock(seconds)})` : ""}`;
  return `📄 ${(name ?? "Document").slice(0, 100)}`;
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export function sizeLabel(bytes: number | null | undefined): string {
  if (!bytes) return "";
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
/** A file name that is safe to show: no folders, no odd characters, at most 120 letters. */
export function cleanName(name: string): string {
  const n = name.split(/[\\/]/).pop()!.replace(/[^\p{L}\p{N} ._()-]/gu, "").trim();
  return (n || "Document").slice(0, 120);
}

/** Photos are made smaller on the phone before upload (longest side 1600 px, JPEG): faster on mobile data. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const t = baseType(file.type);
  if (t === "image/heic" || t === "image/heif" || typeof createImageBitmap === "undefined") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

const rid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));

export type UploadResult = { ok: true; attachment: Attachment } | { ok: false; code: string };

/** Upload one file into this member's folder of the chat. The message is sent after, pointing at the stored file. */
export async function uploadChatFile(supabase: SupabaseClient, conv: string, me: string, blob: Blob, opts: { name?: string; seconds?: number } = {}): Promise<UploadResult> {
  const type = baseType(blob.type);
  const ext = extFor(type);
  const kind = kindFor(type);
  if (!ext || !kind) return { ok: false, code: "file_type" };
  if (blob.size > FILE_MAX) return { ok: false, code: "file_too_big" };
  if (blob.size === 0) return { ok: false, code: "failed" };
  const path = `${conv}/${me}/${rid()}.${ext}`;
  const { error } = await supabase.storage.from(CHAT_BUCKET).upload(path, blob, { contentType: type, upsert: false, cacheControl: "3600" });
  if (error) return { ok: false, code: /mime|type/i.test(error.message) ? "file_type" : /size|large/i.test(error.message) ? "file_too_big" : "failed" };
  return {
    ok: true,
    attachment: { path, kind, name: kind === "pdf" ? cleanName(opts.name ?? "Document.pdf") : null, size: blob.size, seconds: kind === "voice" ? Math.min(VOICE_MAX_SECONDS, Math.round(opts.seconds ?? 0)) : null },
  };
}

// Signed links last an hour; kept in memory so scrolling back doesn't ask again.
const signed = new Map<string, { url: string; until: number }>();
export async function chatFileUrl(supabase: SupabaseClient, path: string): Promise<string | null> {
  const hit = signed.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data } = await supabase.storage.from(CHAT_BUCKET).createSignedUrl(path, 3600);
  if (!data?.signedUrl) return null;
  signed.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
export const forgetChatFile = (path: string) => signed.delete(path);

/** The voice format this browser can record (Chrome/Android: webm; iPhone: mp4). */
export function voiceType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/aac"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return null;
}

export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥"] as const;
export const EDIT_MINUTES = 15;
