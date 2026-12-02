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

/**
 * Mejora la foto de una portada con la guía de la IA: gira, recorta solo la tapa (sin fondo),
 * corrige balance de blancos y niveles (colores más fieles y vivos) y luego optimiza para la web
 * (agranda si es pequeña, enfoque suave, WebP). No inventa nada: solo ajusta la foto real.
 */
export async function improveCover(file: Blob, ai: { box: [number, number, number, number] | null; rotation: number } | null): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await decode(file);
    const W = bmp.width, H = bmp.height;
    // 1) Recorte en coordenadas de la foto original (box_2d = [ymin, xmin, ymax, xmax] de 0 a 1000) con un pequeño margen
    let sx = 0, sy = 0, sw = W, sh = H;
    if (ai?.box) {
      const [y0, x0, y1, x1] = ai.box;
      const pad = 0.015;
      sx = Math.max(0, (x0 / 1000 - pad) * W); sy = Math.max(0, (y0 / 1000 - pad) * H);
      sw = Math.min(W, (x1 / 1000 + pad) * W) - sx; sh = Math.min(H, (y1 / 1000 + pad) * H) - sy;
      if (sw < W * 0.15 || sh < H * 0.15) { sx = 0; sy = 0; sw = W; sh = H; }
    }
    // 2) Giro
    const rot = ai?.rotation ?? 0;
    const turn = rot === 90 || rot === 270;
    const scale = Math.min(1, 1800 / Math.max(sw, sh));
    const cw = Math.round((turn ? sh : sw) * scale), ch = Math.round((turn ? sw : sh) * scale);
    const canvas = document.createElement("canvas");
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((rot * Math.PI) / 180);
    const dw = sw * scale, dh = sh * scale;
    ctx.drawImage(bmp, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if ("close" in bmp) (bmp as ImageBitmap).close();
    // 3) Balance de blancos + niveles automáticos
    autoLevels(ctx, cw, ch);
    const mid = await toBlob(canvas, "image/jpeg", 0.95);
    if (!mid) return optimizeImage(file, { maxSide: 1200, quality: 0.85, enhance: true });
    // 4) Optimización final para la galería
    return optimizeImage(mid, { maxSide: 1200, quality: 0.85, enhance: true });
  } catch { return optimizeImage(file, { maxSide: 1200, quality: 0.85, enhance: true }); }
}

/** Estira cada canal entre sus percentiles 0.5% y 99.5% (con tope para no exagerar). */
function autoLevels(ctx: CanvasRenderingContext2D, w: number, h: number) {
  if (w * h > 4_000_000) return;
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let i = 0; i < d.length; i += 4) { hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; }
  const n = w * h, lo = n * 0.005, hi = n * 0.995;
  const lut = hist.map((hst) => {
    let a = 0, b = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hst[v]; if (acc > lo) { a = v; break; } }
    acc = 0;
    for (let v = 0; v < 256; v++) { acc += hst[v]; if (acc >= hi) { b = v; break; } }
    // Límite: no más de ~40 niveles de recorte por extremo (evita colores falsos)
    a = Math.min(a, 40); b = Math.max(b, 215);
    const t = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) t[v] = ((v - a) * 255) / Math.max(1, b - a);
    return t;
  });
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
  ctx.putImageData(img, 0, 0);
}
