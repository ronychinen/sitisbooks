import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";

// Publicación en Instagram desde el admin (Instagram API con inicio de sesión de Instagram).
export const runtime = "nodejs";
export const maxDuration = 60;

// Token de Instagram Login (IGAA…) → graph.instagram.com; token de sistema de Meta (EAA…, no vence) → graph.facebook.com
const hostFor = (token: string) => (token.startsWith("IG") ? "https://graph.instagram.com" : "https://graph.facebook.com");
type Creds = { user_id: string | null; token: string | null; updated_at: string | null };

async function creds() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_instagram_creds");
  if (error) return { supabase, c: null, err: "Solo el admin puede usar Instagram." };
  const c = (Array.isArray(data) ? data[0] : data) as Creds | null;
  if (!c?.user_id || !c?.token) return { supabase, c: null, err: "Falta conectar Instagram en Tarifas y pagos (ID y token)." };
  // El token de Instagram Login dura 60 días: se renueva solo si tiene más de 20 días (el token de sistema no vence)
  if (c.token.startsWith("IG") && c.updated_at && Date.now() - new Date(c.updated_at).getTime() > 20 * 86400000) {
    const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(c.token)}`).then((x) => x.json()).catch(() => null);
    if (r?.access_token) { c.token = r.access_token; await supabase.rpc("admin_set_instagram", { p_user_id: null, p_token: r.access_token }); }
  }
  return { supabase, c, err: null };
}

const igErr = (j: { error?: { message?: string; error_user_msg?: string } }) => j?.error?.error_user_msg || j?.error?.message || "Instagram rechazó la solicitud.";

// GET: estado de la conexión (para Tarifas y pagos)
export async function GET() {
  const { c, err } = await creds();
  if (!c) return NextResponse.json({ ok: false, error: err });
  const j = await fetch(`${hostFor(c.token!)}/${c.user_id}?fields=username&access_token=${encodeURIComponent(c.token!)}`).then((x) => x.json()).catch(() => ({}));
  if (!j?.username) return NextResponse.json({ ok: false, error: igErr(j) });
  return NextResponse.json({ ok: true, username: j.username, updated_at: c.updated_at });
}

// POST { bookId, caption }: crea el post y lo publica
export async function POST(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "No permitido" }, { status: 403 });
  const { bookId, caption, bg } = await req.json().catch(() => ({}));
  const bgq = typeof bg === "string" && /^(pb)?\d{1,12}$/.test(bg) ? `&bg=${bg}` : "";
  if (typeof bookId !== "string" || !/^[0-9a-f-]{36}$/i.test(bookId)) return NextResponse.json({ error: "Libro inválido" }, { status: 400 });
  const text = String(caption ?? "").slice(0, 2200);
  const { supabase, c, err } = await creds();
  if (!c) return NextResponse.json({ error: err }, { status: 400 });
  const token = encodeURIComponent(c.token!);
  const IG = hostFor(c.token!);

  // 1) Contenedor con la imagen (Instagram la descarga desde nuestra URL pública)
  const imageUrl = `${SITE_URL}/api/ig-image/${bookId}.jpg?v=${Date.now()}${bgq}`;
  const body = new URLSearchParams({ image_url: imageUrl, caption: text, alt_text: "Portada del libro disponible en Sitisbooks" });
  const created = await fetch(`${IG}/${c.user_id}/media?access_token=${token}`, { method: "POST", body }).then((x) => x.json()).catch(() => ({}));
  if (!created?.id) return NextResponse.json({ error: igErr(created) }, { status: 502 });

  // 2) Esperar a que Instagram procese la imagen
  for (let i = 0; i < 12; i++) {
    const st = await fetch(`${IG}/${created.id}?fields=status_code&access_token=${token}`).then((x) => x.json()).catch(() => ({}));
    if (st?.status_code === "FINISHED") break;
    if (st?.status_code === "ERROR" || st?.status_code === "EXPIRED") return NextResponse.json({ error: "Instagram no pudo procesar la imagen." }, { status: 502 });
    await new Promise((r) => setTimeout(r, 2000));
  }

  // 3) Publicar
  const pub = await fetch(`${IG}/${c.user_id}/media_publish?access_token=${token}`, { method: "POST", body: new URLSearchParams({ creation_id: created.id }) }).then((x) => x.json()).catch(() => ({}));
  if (!pub?.id) return NextResponse.json({ error: igErr(pub) }, { status: 502 });
  const info = await fetch(`${IG}/${pub.id}?fields=permalink&access_token=${token}`).then((x) => x.json()).catch(() => ({}));
  await supabase.rpc("admin_mark_ig_posted", { p_book: bookId, p_media_id: pub.id, p_permalink: info?.permalink ?? null });
  return NextResponse.json({ ok: true, permalink: info?.permalink ?? null });
}
