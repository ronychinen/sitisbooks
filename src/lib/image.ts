/**
 * Optimiza una foto antes de subirla: corrige la orientación, la reduce a un tamaño
 * adecuado para la web, elimina los metadatos (ubicación GPS, cámara) y la guarda en WebP
 * (o JPEG si el navegador no soporta WebP). Si algo falla, devuelve el archivo original.
 */
export async function optimizeImage(file: File, { maxSide = 1200, quality = 0.82 }: { maxSide?: number; quality?: number } = {}): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  try {
    const bmp = await decode(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // fondo blanco para PNG con transparencia
    ctx.drawImage(bmp, 0, 0, w, h);
    if ("close" in bmp) (bmp as ImageBitmap).close();
    let out = await toBlob(canvas, "image/webp", quality);
    if (!out || out.type !== "image/webp") out = await toBlob(canvas, "image/jpeg", quality);
    if (!out) return file;
    // Si ya era una imagen liviana y no hubo que reducirla, no la empeoramos
    return out.size < file.size || scale < 1 ? out : file;
  } catch { return file; }
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* sigue con <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async"; img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob((b) => ok(b), type, q));

export const extFor = (b: Blob) => (b.type === "image/webp" ? "webp" : b.type === "image/png" ? "png" : b.type === "application/pdf" ? "pdf" : "jpg");
