// Before a photo is uploaded: turn it the right way up, shrink it and save it as a JPEG in the browser. Smaller files load
// faster on phones, and JPEG is what the digital ID picture maker reads. Falls back to the original file if the browser
// cannot do it.
export async function shrinkPhoto(file: File, maxW: number, maxH: number): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const k = Math.min(1, maxW / bmp.width, maxH / bmp.height);
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86));
    return blob && blob.size < file.size * 1.2 ? blob : file;
  } catch {
    return file;
  }
}
