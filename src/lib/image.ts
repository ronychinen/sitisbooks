/**
 * Optimiza una foto antes de subirla: corrige la orientación, la reduce a un tamaño
 * adecuado para la web, elimina los metadatos (ubicación GPS, cámara) y la guarda en WebP
 * (o JPEG si el navegador no soporta WebP). Si algo falla, devuelve el archivo original.
 * Con `enhance` (portadas): agranda fotos pequeñas, sube un poco contraste/color y aplica un
 * enfoque suave para que se vean más nítidas.
 */
export async function optimizeImage(file: Blob, { maxSide = 1200, quality = 0.82, enhance = false }: { maxSide?: number; quality?: number; enhance?: boolean } = {}): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  try {
    const bmp = await decode(file);
    const long = Math.max(bmp.width, bmp.height);
    const minLong = enhance ? Math.min(900, maxSide) : 0;
    // Reduce si es grande; con enhance, agranda hasta 2× si es muy pequeña
    const scale = long > maxSide ? maxSide / long : long < minLong ? Math.min(2, minLong / long) : 1;
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: enhance });
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // fondo blanco para PNG con transparencia
    if (enhance && "filter" in ctx) ctx.filter = "contrast(1.06) saturate(1.08)";
    ctx.drawImage(bmp, 0, 0, w, h);
    if ("filter" in ctx) ctx.filter = "none";
    if ("close" in bmp) (bmp as ImageBitmap).close();
    if (enhance) sharpen(ctx, w, h, scale > 1 ? 0.5 : 0.3);
    let out = await toBlob(canvas, "image/webp", quality);
    if (!out || out.type !== "image/webp") out = await toBlob(canvas, "image/jpeg", quality);
    if (!out) return file;
    // Si ya era una imagen liviana y no hubo cambios, no la empeoramos
    return enhance || out.size < file.size || scale !== 1 ? out : file;
  } catch { return file; }
}

/** Enfoque (unsharp mask 3×3) aplicado sobre el canvas. amount 0–1. */
function sharpen(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  if (w < 3 || h < 3 || w * h > 4_000_000) return;
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data, dst = new Uint8ClampedArray(src);
  const k = amount, c = 1 + 4 * k;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const v = c * src[i + ch] - k * (src[i - 4 + ch] + src[i + 4 + ch] + src[i - w * 4 + ch] + src[i + w * 4 + ch]);
        dst[i + ch] = v;
      }
    }
  }
  img.data.set(dst);
  ctx.putImageData(img, 0, 0);
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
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
