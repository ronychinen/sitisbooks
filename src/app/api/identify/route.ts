import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { GENRES } from "@/lib/constants";

export const runtime = "nodejs";
export const maxDuration = 20;

import { geminiModels as models } from "@/lib/gemini";

const PROMPT = `Eres un experto bibliotecario. La imagen debería ser la portada (o lomo) de un libro.
Identifica el libro y ubica la portada en la foto. Responde SOLO en JSON con: title, author, genre, confidence, box_2d, rotation, summary.
- title: título tal como se publicó en español si la portada está en español (sin subtítulos largos, sin editorial).
- author: nombre completo del autor o autores (separados por " y "). No incluyas prologuistas ni traductores.
- genre: uno de esta lista exacta o cadena vacía: ${GENRES.join(", ")}.
- confidence: número de 0 a 1.
- box_2d: [ymin, xmin, ymax, xmax] de la portada del libro (solo la tapa frontal, sin fondo ni manos), normalizado de 0 a 1000. Si no hay libro, [0,0,1000,1000].
- rotation: grados en sentido horario que hay que girar la foto para que el texto de la portada quede derecho: 0, 90, 180 o 270.
- summary: reseña breve en español neutro (2 a 4 oraciones, máximo 450 caracteres) de qué trata el libro, sin spoilers del final, en tono cálido que invite a leerlo. Solo si conoces el libro con seguridad; si no, cadena vacía. No inventes datos.
Si no es un libro o no puedes leerlo, title y author vacíos y confidence 0.`;

// Límite simple por usuario (por instancia): 20 por hora
const hits = new Map<string, number[]>();
function allowed(id: string) {
  const now = Date.now(), win = 3600_000;
  const arr = (hits.get(id) ?? []).filter((t) => now - t < win);
  if (arr.length >= 20) return false;
  arr.push(now); hits.set(id, arr);
  return true;
}

export async function POST(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "No permitido" }, { status: 403 });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "IA no configurada" }, { status: 503 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  // Admin sin límite por hora (para mejorar portadas en lote)
  const isAdmin = (await supabase.rpc("is_admin")).data === true;
  if (!isAdmin && !allowed(user.id)) return NextResponse.json({ error: "Demasiados intentos. Escribe los datos a mano." }, { status: 429 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof Blob) || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 4 * 1024 * 1024)
    return NextResponse.json({ error: "Imagen no válida" }, { status: 400 });
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");

  const body = {
    contents: [{ parts: [{ inline_data: { mime_type: file.type, data } }, { text: PROMPT }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" }, author: { type: "STRING" }, genre: { type: "STRING" }, confidence: { type: "NUMBER" },
          box_2d: { type: "ARRAY", items: { type: "INTEGER" } }, rotation: { type: "INTEGER" }, summary: { type: "STRING" },
        },
        required: ["title", "author", "genre", "confidence", "box_2d", "rotation", "summary"],
      },
    },
  };

  const errors: string[] = [];
  for (const model of await models(key)) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) { const t = (await r.text()).slice(0, 300); console.error("identify", model, r.status, t); errors.push(`${model}: ${r.status}`); continue; }
      const j = await r.json();
      const text: string = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      const out = JSON.parse(text);
      const title = String(out.title ?? "").trim().slice(0, 160);
      const author = String(out.author ?? "").trim().slice(0, 120);
      const genre = (GENRES as readonly string[]).includes(out.genre) ? out.genre : "";
      const confidence = Math.max(0, Math.min(1, Number(out.confidence) || 0));
      // Recorte y giro sugeridos (se validan aquí; el cliente los aplica)
      const b = Array.isArray(out.box_2d) && out.box_2d.length === 4 ? out.box_2d.map((n: unknown) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0)))) : null;
      const box = b && b[2] - b[0] > 150 && b[3] - b[1] > 150 && (b[2] - b[0]) * (b[3] - b[1]) < 990_000 ? b : null;
      const rotation = [0, 90, 180, 270].includes(Number(out.rotation)) ? Number(out.rotation) : 0;
      const ok = !!title && confidence >= 0.4;
      const summary = ok && confidence >= 0.6 ? String(out.summary ?? "").trim().slice(0, 600) : "";
      return NextResponse.json({ found: ok, title: ok ? title : "", author: ok ? author : "", genre: ok ? genre : "", summary, confidence, box, rotation });
    } catch (e) { console.error("identify", model, e); errors.push(`${model}: error`); }
  }
  return NextResponse.json({ found: false, error: "No disponible", detail: errors }, { status: 502 });
}

// Diagnóstico (sin datos sensibles): ¿hay clave y qué modelos se usarían?
export async function GET() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ configured: false });
  return NextResponse.json({ configured: true, models: await models(key) });
}
