import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// failOn "none": a photo missing its last few lines still opens, the way browsers show it.
/** Saves one photo again as a JPG of at most 1600 pixels. That checks it really is a photo and drops its hidden location. */
export async function savePropertyPhoto(db: SupabaseClient, bytes: Uint8Array): Promise<string> {
  const sharp = (await import("sharp")).default;
  const jpg = await sharp(Buffer.from(bytes), { failOn: "none" }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 82 }).toBuffer();
  const path = `property-photos/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  const { error } = await db.storage.from("media").upload(path, jpg, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error("upload");
  return path;
}
