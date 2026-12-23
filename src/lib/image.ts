/** Shrinks a chosen photo to a small WebP/JPEG data URL. Re-encoding also strips location and camera metadata. */
export async function compressPhoto(file: File, maxSide = 640, maxChars = 120_000): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Use a JPG, PNG or WebP photo.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Photos up to 20 MB are supported.");
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That photo couldn't be read."); });
  const canvas = document.createElement("canvas");
  try {
    for (const side of [maxSide, 480, 360]) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      canvas.width = Math.max(1, Math.round(bmp.width * k)); canvas.height = Math.max(1, Math.round(bmp.height * k));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser can't process photos.");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      for (const q of [0.82, 0.68, 0.5]) {
        let url = canvas.toDataURL("image/webp", q);
        if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", q); // Safari has no WebP encoder
        if (url.length <= maxChars) return url;
      }
    }
  } finally { bmp.close(); }
  throw new Error("That photo is too detailed to store. Try a smaller one.");
}
