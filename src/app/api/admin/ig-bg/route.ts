import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { geminiJSON } from "@/lib/gemini";

export const runtime = "nodejs";
export const maxDuration = 20;

type Photo = { id: string; by: string; thumb: string };

// GET ?book=<id>: fotos de Pexels que hacen referencia al libro (para el fondo del post). Solo admin.
export async function GET(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "No permitido" }, { status: 403 });
  const supabase = await createClient();
  if ((await supabase.rpc("is_admin")).data !== true) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const pexels = process.env.PEXELS_API_KEY, pixabay = process.env.PIXABAY_API_KEY;
  if (!pexels && !pixabay) return NextResponse.json({ error: "Falta configurar PIXABAY_API_KEY en Vercel." }, { status: 503 });

  const id = req.nextUrl.searchParams.get("book") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Libro inválido" }, { status: 400 });
  const { data: b } = await supabase.from("books").select("title, author, genre, description").eq("id", id).maybeSingle();
  if (!b) return NextResponse.json({ error: "Libro no encontrado" }, { status: 404 });

  // La IA propone búsquedas en inglés (Pexels encuentra más) que evoquen el tema del libro
  const ai = await geminiJSON<{ queries: string[] }>(
    `Libro: "${b.title}" de ${b.author}. Género: ${b.genre}. ${b.description ? `Reseña: ${String(b.description).slice(0, 500)}` : ""}
Propón 3 búsquedas cortas EN INGLÉS (2 a 4 palabras) para encontrar una foto de stock atmosférica que sirva de fondo para promocionar este libro en Instagram.
Deben evocar el tema, la época o el ambiente (ej. "vintage warship ocean", "old apothecary bottles", "foggy london street"), sin personas reconocibles, sin texto ni logos, sin violencia gráfica. La primera, la más evocadora.`,
    { type: "OBJECT", properties: { queries: { type: "ARRAY", items: { type: "STRING" } } }, required: ["queries"] },
  );
  const queries = [...(ai?.queries ?? []).map((q) => String(q).slice(0, 60)).filter(Boolean), `${b.genre === "Novela" ? "books" : b.genre} reading atmosphere`, "vintage books library"].slice(0, 5);

  const seen = new Set<string>();
  const photos: Photo[] = [];
  for (const q of queries) {
    try {
      if (pixabay) {
        // Pixabay (ids con prefijo "pb")
        const r = await fetch(`https://pixabay.com/api/?key=${pixabay}&q=${encodeURIComponent(q)}&image_type=photo&orientation=vertical&safesearch=true&per_page=10&lang=en`, { signal: AbortSignal.timeout(8000) });
        if (r.ok) for (const p of (await r.json()).hits ?? []) {
          const pid = `pb${p.id}`;
          if (!seen.has(pid)) { seen.add(pid); photos.push({ id: pid, by: String(p.user ?? ""), thumb: p.webformatURL ?? p.previewURL }); }
        }
      } else if (pexels) {
        const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=portrait&per_page=8`, { headers: { Authorization: pexels }, signal: AbortSignal.timeout(8000) });
        if (r.ok) for (const p of (await r.json()).photos ?? []) {
          const pid = String(p.id);
          if (!seen.has(pid)) { seen.add(pid); photos.push({ id: pid, by: String(p.photographer ?? ""), thumb: p.src?.medium ?? p.src?.small }); }
        }
      }
    } catch { /* siguiente búsqueda */ }
    if (photos.length >= 12) break;
  }
  return NextResponse.json({ photos: photos.slice(0, 12), queries });
}
