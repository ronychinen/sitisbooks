import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";

// Publicación en la página de Facebook de Sitisbooks (Graph API con token de página).
export const runtime = "nodejs";
export const maxDuration = 60;

const FB = "https://graph.facebook.com";
type Creds = { page_id: string | null; token: string | null; updated_at: string | null };
const fbErr = (j: { error?: { message?: string; error_user_msg?: string } }) => j?.error?.error_user_msg || j?.error?.message || "Facebook rechazó la solicitud.";

async function creds() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_facebook_creds");
  if (error) return { supabase, c: null, err: "Solo el admin puede usar Facebook." };
  const c = (Array.isArray(data) ? data[0] : data) as Creds | null;
  if (!c?.page_id || !c?.token) return { supabase, c: null, err: "Falta conectar Facebook en Tarifas y pagos (ID de página y token)." };
  return { supabase, c, err: null };
}

export async function GET() {
  const { c, err } = await creds();
  if (!c) return NextResponse.json({ ok: false, error: err });
  const j = await fetch(`${FB}/${c.page_id}?fields=name&access_token=${encodeURIComponent(c.token!)}`).then((x) => x.json()).catch(() => ({}));
  if (!j?.name) return NextResponse.json({ ok: false, error: fbErr(j) });
  return NextResponse.json({ ok: true, username: j.name, updated_at: c.updated_at });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ error: "No permitido" }, { status: 403 });
  const { bookId, caption, bg } = await req.json().catch(() => ({}));
  const bgq = typeof bg === "string" && /^(pb)?\d{1,12}$/.test(bg) ? `&bg=${bg}` : "";
  if (typeof bookId !== "string" || !/^[0-9a-f-]{36}$/i.test(bookId)) return NextResponse.json({ error: "Libro inválido" }, { status: 400 });
  const { supabase, c, err } = await creds();
  if (!c) return NextResponse.json({ error: err }, { status: 400 });
  const body = new URLSearchParams({ url: `${SITE_URL}/api/ig-image/${bookId}.jpg?v=${Date.now()}${bgq}`, caption: String(caption ?? "").slice(0, 5000), access_token: c.token! });
  const r = await fetch(`${FB}/${c.page_id}/photos`, { method: "POST", body }).then((x) => x.json()).catch(() => ({}));
  if (!r?.id) return NextResponse.json({ error: fbErr(r) }, { status: 502 });
  const permalink = `https://www.facebook.com/${r.post_id ?? r.id}`;
  await supabase.rpc("admin_mark_fb_posted", { p_book: bookId, p_permalink: permalink });
  return NextResponse.json({ ok: true, permalink });
}
