"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminBook } from "./BookAdminCard";

const tag = (g: string) => "#" + g.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
const clip = (t: string, n: number) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, "") + "…");

function buildCaption(b: AdminBook, review: string) {
  return [
    `📚 ${b.title} — ${b.author}`,
    `Estado: ${b.condition}`,
    "",
    review ? clip(review, 420) : "",
    review ? "" : null,
    "¿Lo quieres? Pídelo en sitisbooks.com 🔗 (enlace en la bio).",
    "En Sitisbooks donas los libros que ya leíste y recibes los que quieres leer, aquí en Lima.",
    "",
    `#Sitisbooks #BookTokPeru #LibrosLima #LibrosUsados #Bookstagram ${tag(b.genre)}`,
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Vista previa y publicación de un libro en el Instagram de Sitisbooks. */
export default function InstagramPost({ b, onClose }: { b: AdminBook; onClose: () => void }) {
  const router = useRouter();
  const [caption, setCaption] = useState(buildCaption(b, b.description ?? ""));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string; link?: string } | null>(null);
  const preview = `/api/ig-image/${b.id}.jpg?v=${Date.now() >> 16}`;

  // Sin reseña guardada: se busca una para el texto
  useEffect(() => {
    if (b.description) return;
    fetch(`/api/summary?v=2&title=${encodeURIComponent(b.title)}&author=${encodeURIComponent(b.author)}`)
      .then((r) => r.json()).then((j) => { if (j.summary) setCaption(buildCaption(b, j.summary)); }).catch(() => {});
  }, [b]);

  async function publish() {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/instagram", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bookId: b.id, caption }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok || !j.ok) return setMsg({ ok: false, t: j.error || "No se pudo publicar." });
    setMsg({ ok: true, t: "¡Publicado en Instagram!", link: j.permalink ?? undefined });
    router.refresh();
  }

  return (
    <div className="ig-post">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="Vista previa del post" className="ig-preview" />
      <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
        <label>Texto del post <span className="muted" style={{ fontWeight: 400 }}>({caption.length}/2200)</span>
          <textarea rows={12} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </label>
        {msg && <p className={msg.ok ? "note" : "error"} style={{ margin: 0 }}>{msg.t} {msg.link && <a href={msg.link} target="_blank" rel="noopener noreferrer">Ver post ↗</a>}</p>}
        <div className="row" style={{ gap: 8 }}>
          {!msg?.ok && <button type="button" className="btn sm" disabled={busy} onClick={publish}>{busy ? "Publicando… (hasta 30 s)" : "Publicar en Instagram"}</button>}
          <button type="button" className="btn sm ghost" disabled={busy} onClick={onClose}>{msg?.ok ? "Cerrar" : "Cancelar"}</button>
        </div>
      </div>
    </div>
  );
}
