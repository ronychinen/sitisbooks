import { geminiJSON } from "@/lib/gemini";
import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";
import { findSummary } from "@/lib/summary";

export async function GET(req: NextRequest) {
  // Solo para la propia web: evita que otros sitios gasten la cuota de las APIs de libros
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "No permitido" }, { status: 403 });
  const title = (req.nextUrl.searchParams.get("title") || "").trim().slice(0, 160);
  const author = (req.nextUrl.searchParams.get("author") || "").trim().slice(0, 120);
  let r: { summary: string | null; translated?: boolean; ai?: boolean } = await findSummary(title, author);
  // Si no hay reseña en las bases de libros, la IA escribe una breve (solo si conoce el libro)
  if (!r.summary && title.length >= 2 && (await (await createClient()).auth.getUser()).data.user) {
    const out = await geminiJSON<{ known: boolean; summary: string }>(
      `Libro: "${title.replace(/"/g, "'")}"${author ? ` de ${author.replace(/"/g, "'")}` : ""}.
Si conoces este libro con seguridad, escribe una reseña breve en español neutro (2 a 4 oraciones, máximo 450 caracteres) de qué trata, sin spoilers del final, en tono cálido que invite a leerlo. Si no lo conoces o no estás seguro, known=false y summary vacío. No inventes.`,
      { type: "OBJECT", properties: { known: { type: "BOOLEAN" }, summary: { type: "STRING" } }, required: ["known", "summary"] },
    );
    if (out?.known && out.summary?.trim()) r = { summary: out.summary.trim().slice(0, 600), ai: true };
  }
  const cache = !r.summary ? "public, max-age=600" : r.translated ? "public, max-age=86400, s-maxage=2592000" : "public, max-age=86400, s-maxage=604800";
  return NextResponse.json(r, { headers: { "Cache-Control": cache } });
}
