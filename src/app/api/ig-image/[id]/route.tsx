import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { LOGO_BLUE, LOGO_CIRCLE, LOGO_GOLD, LOGO_PATH, LOGO_VIEWBOX } from "@/lib/logo";

// Imagen 1080×1350 (4:5) para publicar un libro en Instagram. Instagram exige JPEG con URL pública.
export const runtime = "nodejs";
export const maxDuration = 30;

const W = 1080, H = 1350;

async function coverDataUri(url: string | null) {
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const png = await sharp(Buffer.from(await r.arrayBuffer())).rotate().resize({ height: 860, width: 640, fit: "inside", withoutEnlargement: false }).png().toBuffer();
    const meta = await sharp(png).metadata();
    return { src: `data:image/png;base64,${png.toString("base64")}`, w: meta.width ?? 573, h: meta.height ?? 860 };
  } catch { return null; }
}

// Fondo temático: foto de Pixabay ("pb123") o Pexels ("123"), descargada y recortada a 1080×1350
async function backgroundPhoto(bg: string | null) {
  if (!bg || !/^(pb)?\d{1,12}$/.test(bg)) return null;
  try {
    let url: string | undefined, by = "", site = "";
    if (bg.startsWith("pb")) {
      const key = process.env.PIXABAY_API_KEY;
      if (!key) return null;
      const m = await fetch(`https://pixabay.com/api/?key=${key}&id=${bg.slice(2)}`, { signal: AbortSignal.timeout(8000) });
      if (!m.ok) return null;
      const p = (await m.json()).hits?.[0];
      url = p?.largeImageURL; by = String(p?.user ?? ""); site = "Pixabay";
    } else {
      const key = process.env.PEXELS_API_KEY;
      if (!key) return null;
      const m = await fetch(`https://api.pexels.com/v1/photos/${bg}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000) });
      if (!m.ok) return null;
      const p = await m.json();
      url = p?.src?.large2x || p?.src?.original; by = String(p?.photographer ?? ""); site = "Pexels";
    }
    if (!url) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const jpg = await sharp(Buffer.from(await r.arrayBuffer())).resize(W, H, { fit: "cover", position: "attention" }).modulate({ brightness: 0.9 }).jpeg({ quality: 85 }).toBuffer();
    return { src: `data:image/jpeg;base64,${jpg.toString("base64")}`, by: `${by.slice(0, 40)} / ${site}` };
  } catch { return null; }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bookId = id.replace(/\.jpe?g$/i, "");
  if (!/^[0-9a-f-]{36}$/i.test(bookId)) return new Response("No encontrado", { status: 404 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data: b } = await sb.from("catalog").select("title, author, cover_url, genre, condition").eq("id", bookId).maybeSingle();
  if (!b) return new Response("No encontrado", { status: 404 });
  const [cover, photo] = await Promise.all([coverDataUri(b.cover_url), backgroundPhoto(new URL(req.url).searchParams.get("bg"))]);

  const png = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", position: "relative", fontFamily: "sans-serif", color: "#fff", background: "linear-gradient(165deg, #3B78E7 0%, #2F6BDB 45%, #1D4BA6 100%)" }}>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.src} width={W} height={H} style={{ position: "absolute", top: 0, left: 0 }} alt="" />
        )}
        {photo && <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex", background: "linear-gradient(180deg, rgba(10,18,40,0.55) 0%, rgba(10,18,40,0.05) 22%, rgba(10,18,40,0.10) 55%, rgba(10,18,40,0.85) 82%, rgba(10,18,40,0.92) 100%)" }} />}
        {photo?.by && <div style={{ position: "absolute", right: 24, bottom: 10, display: "flex", fontSize: 16, opacity: 0.7 }}>{`Foto: ${photo.by}`}</div>}
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", padding: "48px 64px", position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <svg width={64} height={64} viewBox={LOGO_VIEWBOX}><circle {...LOGO_CIRCLE} fill="#fff" /><path d={LOGO_PATH} fill={LOGO_BLUE} /></svg>
            <div style={{ fontSize: 40, fontWeight: 700, marginLeft: 16 }}>Sitisbooks</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#16213A", background: LOGO_GOLD, borderRadius: 999, padding: "10px 24px" }}>Disponible en Lima</div>
        </div>

        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", marginTop: 28, marginBottom: 28 }}>
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover.src} width={cover.w} height={cover.h} style={{ borderRadius: 14, boxShadow: photo ? "0 40px 80px rgba(0,0,0,0.7)" : "0 30px 60px rgba(8,20,50,0.45)" }} alt="" />
          ) : (
            <div style={{ width: 560, height: 820, borderRadius: 14, background: "#16213A", display: "flex", alignItems: "center", justifyContent: "center", padding: 48, fontSize: 56, fontWeight: 700, textAlign: "center" }}>{b.title}</div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 54, fontWeight: 700, lineHeight: 1.12, maxHeight: 122, overflow: "hidden" }}>{b.title}</div>
          <div style={{ fontSize: 34, opacity: 0.9, marginTop: 8 }}>{b.author}</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 22 }}>
            <div style={{ display: "flex" }}>
              <div style={{ display: "flex", fontSize: 26, background: "rgba(255,255,255,0.16)", borderRadius: 999, padding: "8px 20px", marginRight: 12 }}>{b.genre}</div>
              <div style={{ display: "flex", fontSize: 26, background: "rgba(255,255,255,0.16)", borderRadius: 999, padding: "8px 20px" }}>{b.condition}</div>
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, color: LOGO_GOLD }}>sitisbooks.com</div>
          </div>
        </div>
      </div>
      </div>
    ),
    { width: W, height: H },
  );
  const jpg = await sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=3600" } });
}
