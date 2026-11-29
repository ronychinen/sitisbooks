import { NextResponse, type NextRequest } from "next/server";

// Identifica un libro a partir del texto leído en la foto de la portada (OCR).
type Hit = { title: string; author: string; url: string | null; year?: string; score: number };

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (t: string) => norm(t).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2);

async function google(q: string): Promise<Omit<Hit, "score">[]> {
  const u = new URL("https://www.googleapis.com/books/v1/volumes");
  u.searchParams.set("q", q); u.searchParams.set("maxResults", "15"); u.searchParams.set("printType", "books");
  if (process.env.GOOGLE_BOOKS_API_KEY) u.searchParams.set("key", process.env.GOOGLE_BOOKS_API_KEY);
  const r = await fetch(u, { signal: AbortSignal.timeout(7000) });
  if (!r.ok) return [];
  const j = await r.json();
  type V = { volumeInfo?: { title?: string; subtitle?: string; authors?: string[]; publishedDate?: string; imageLinks?: { thumbnail?: string; smallThumbnail?: string } } };
  return (j.items ?? []).map((i: V) => i.volumeInfo).filter((v: V["volumeInfo"]) => v?.title).map((v: NonNullable<V["volumeInfo"]>) => ({
    title: v.title!, author: v.authors?.[0] ?? "", year: v.publishedDate?.slice(0, 4),
    url: (v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail)?.replace(/^http:/, "https:").replace("&edge=curl", "") ?? null,
  }));
}

async function apple(q: string): Promise<Omit<Hit, "score">[]> {
  const u = new URL("https://itunes.apple.com/search");
  u.searchParams.set("term", q); u.searchParams.set("media", "ebook"); u.searchParams.set("country", "pe"); u.searchParams.set("limit", "15");
  const r = await fetch(u, { signal: AbortSignal.timeout(7000) });
  if (!r.ok) return [];
  const j = await r.json();
  type It = { trackName?: string; artistName?: string; artworkUrl100?: string; releaseDate?: string };
  return (j.results ?? []).filter((x: It) => x.trackName).map((x: It) => ({
    title: x.trackName!, author: x.artistName ?? "", year: x.releaseDate?.slice(0, 4),
    url: x.artworkUrl100 ? x.artworkUrl100.replace("/100x100bb.", "/600x600bb.") : null,
  }));
}

export async function GET(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "No permitido" }, { status: 403 });
  const text = (req.nextUrl.searchParams.get("text") || "").slice(0, 400);
  const big = (req.nextUrl.searchParams.get("big") || "").slice(0, 160);
  const ocr = new Set(words(`${big} ${text}`));
  const bigW = new Set(words(big));
  if (ocr.size === 0) return NextResponse.json({ hits: [] });

  const qBig = words(big).slice(0, 8).join(" ");
  const qAll = [...ocr].slice(0, 12).join(" ");
  const lists = await Promise.all([
    qBig ? google(qBig).catch(() => []) : Promise.resolve([]),
    google(qAll).catch(() => []),
    apple(qBig || qAll).catch(() => []),
  ]);

  // Puntaje: cuántas palabras del título y del autor aparecen en el texto de la foto
  const seen = new Map<string, Hit>();
  for (const h of lists.flat()) {
    const tw = words(h.title), aw = words(h.author);
    if (!tw.length) continue;
    const tHit = tw.filter((w) => ocr.has(w)).length / tw.length;
    const aHit = aw.length ? aw.filter((w) => ocr.has(w)).length / aw.length : 0;
    // El título suele ser la letra más grande de la portada: pesa más si aparece ahí
    const tBig = tw.filter((w) => bigW.has(w)).length / tw.length;
    const score = tHit * 2 + tBig * 2 + aHit + (h.url ? 0.1 : 0);
    if (tHit < 0.5) continue;
    const key = `${tw.join(" ")}|${aw.join(" ")}`;
    const prev = seen.get(key);
    if (!prev || score > prev.score || (!prev.url && h.url)) seen.set(key, { ...h, score: Math.max(score, prev?.score ?? 0), url: h.url ?? prev?.url ?? null });
  }
  const hits = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, 6);
  return NextResponse.json({ hits }, { headers: { "Cache-Control": "private, max-age=300" } });
}
