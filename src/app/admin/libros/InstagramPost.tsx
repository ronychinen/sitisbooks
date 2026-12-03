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

/** Vista previa y publicación de un libro en Instagram y/o Facebook de Sitisbooks. */
export default function InstagramPost({ b, onClose }: { b: AdminBook; onClose: () => void }) {
  const router = useRouter();
  const [caption, setCaption] = useState(buildCaption(b, b.description ?? ""));
  const [busy, setBusy] = useState(false);
  const [ig, setIg] = useState(!b.ig_posted_at);
  const [fb, setFb] = useState(!b.fb_posted_at);
  const [results, setResults] = useState<{ net: string; ok: boolean; t: string; link?: string }[]>([]);
  const done = results.length > 0 && results.every((r) => r.ok);
  const [imgLoading, setImgLoading] = useState(true);
  const preview = `/api/ig-image/${b.id}.jpg?v=${Date.now() >> 16}`;
  useEffect(() => setImgLoading(true), [preview]);


  // Sin reseña guardada: se busca una para el texto
  useEffect(() => {
    if (b.description) return;
    fetch(`/api/summary?v=2&title=${encodeURIComponent(b.title)}&author=${encodeURIComponent(b.author)}`)
      .then((r) => r.json()).then((j) => { if (j.summary) setCaption(buildCaption(b, j.summary)); }).catch(() => {});
  }, [b]);

  async function publish() {
    setBusy(true); setResults([]);
    const out: typeof results = [];
    for (const [net, on, url] of [["Instagram", ig, "/api/admin/instagram"], ["Facebook", fb, "/api/admin/facebook"]] as const) {
      if (!on) continue;
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bookId: b.id, caption }) });
      const j = await r.json().catch(() => ({}));
      out.push(r.ok && j.ok ? { net, ok: true, t: "publicado", link: j.permalink ?? undefined } : { net, ok: false, t: j.error || "no se pudo publicar" });
      setResults([...out]);
    }
    setBusy(false);
    if (out.some((x) => x.ok)) router.refresh();
  }

  return (
    <div className="ig-post">
      <div className="stack" style={{ gap: 8 }}>
        <div className="ig-preview-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Vista previa del post" className="ig-preview" onLoad={() => setImgLoading(false)} onError={() => setImgLoading(false)} />
          {imgLoading && <span className="ig-loading">Generando imagen…</span>}
        </div>
      </div>
      <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
        <label>Texto del post <span className="muted" style={{ fontWeight: 400 }}>({caption.length}/2200)</span>
          <textarea rows={12} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </label>
        <div className="row" style={{ gap: 14 }}>
          <label className="check"><input type="checkbox" checked={ig} onChange={(e) => setIg(e.target.checked)} /> Instagram{b.ig_posted_at ? " (ya publicado)" : ""}</label>
          <label className="check"><input type="checkbox" checked={fb} onChange={(e) => setFb(e.target.checked)} /> Facebook{b.fb_posted_at ? " (ya publicado)" : ""}</label>
        </div>
        {results.map((r) => (
          <p key={r.net} className={r.ok ? "note" : "error"} style={{ margin: 0 }}>{r.net}: {r.t}. {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer">Ver post ↗</a>}</p>
        ))}
        <div className="row" style={{ gap: 8 }}>
          {!done && <button type="button" className="btn sm" disabled={busy || (!ig && !fb)} onClick={publish}>{busy ? "Publicando… (hasta 30 s)" : "Publicar"}</button>}
          <button type="button" className="btn sm ghost" disabled={busy} onClick={onClose}>{done ? "Cerrar" : "Cancelar"}</button>
        </div>
      </div>
    </div>
  );
}
