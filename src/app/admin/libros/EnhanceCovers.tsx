"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { extFor, improveCover } from "@/lib/image";
import { identifyCover } from "@/lib/identify";
import BookCover from "@/components/BookCover";
import type { AdminBook } from "./BookAdminCard";

type Done = { b: AdminBook; before: string; after: string | null; error?: string; undone?: boolean };

// Solo fotos subidas por usuarios (las portadas de Apple/Open Library ya vienen en buena calidad) y aún no mejoradas
const pending = (b: AdminBook) => !!b.cover_url && b.status !== "retirado" && b.cover_url.includes("/storage/v1/object/public/portadas/") && !/-ai\.(webp|jpg|jpeg|png)$/i.test(b.cover_url);

/** Mejora en lote las portadas ya cargadas: recorte de la tapa con IA, color/niveles y nitidez. */
export default function EnhanceCovers({ books, adminId }: { books: AdminBook[]; adminId: string }) {
  const router = useRouter();
  const list = books.filter(pending);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<Done[]>([]);
  const [i, setI] = useState(0);

  async function save(b: AdminBook, url: string) {
    return createClient().rpc("admin_update_book", {
      p_book: b.id, p_title: b.title, p_author: b.author, p_genre: b.genre, p_condition: b.condition, p_cover_url: url, p_description: b.description ?? "",
    });
  }

  async function run() {
    setRunning(true); setDone([]);
    const sb = createClient();
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      setI(k + 1);
      try {
        const res = await fetch(b.cover_url!, { cache: "no-store" });
        if (!res.ok) throw new Error("No se pudo descargar");
        const src = await res.blob();
        const ai = await identifyCover(src);
        // En lote no se gira (las portadas ya estaban derechas); solo se recorta si sobra fondo
        const box = ai?.box && (ai.box[2] - ai.box[0]) * (ai.box[3] - ai.box[1]) < 850_000 ? ai.box : null;
        const out = await improveCover(src, { box, rotation: 0 });
        const path = `${adminId}/mejorada-${b.id}-${Date.now()}-ai.${extFor(out)}`;
        const up = await sb.storage.from("portadas").upload(path, out, { contentType: out.type, cacheControl: "31536000" });
        if (up.error) throw new Error("No se pudo subir");
        const url = sb.storage.from("portadas").getPublicUrl(path).data.publicUrl;
        const { error } = await save(b, url);
        if (error) throw new Error(error.message);
        setDone((d) => [...d, { b, before: b.cover_url!, after: url }]);
      } catch (e) {
        setDone((d) => [...d, { b, before: b.cover_url!, after: null, error: e instanceof Error ? e.message : "Error" }]);
      }
    }
    setRunning(false);
    router.refresh();
  }

  async function undo(k: number) {
    const d = done[k];
    const { error } = await save(d.b, d.before);
    if (!error) { setDone((x) => x.map((y, j) => (j === k ? { ...y, undone: true } : y))); router.refresh(); }
  }

  if (!list.length && !done.length) return null;
  const ok = done.filter((d) => d.after).length;

  return (
    <div className="panel stack" style={{ gap: 10 }}>
      <div className="row between" style={{ gap: 10 }}>
        <div className="stack" style={{ gap: 2 }}>
          <b>✨ Mejorar portadas con IA</b>
          <span className="muted" style={{ fontSize: 13 }}>
            {running ? `Procesando ${i} de ${list.length}… no cierres esta página.`
              : done.length ? `Listo: ${ok} mejorada(s)${done.length - ok ? `, ${done.length - ok} con error` : ""}. Revisa el antes y después; puedes deshacer cualquiera.`
              : `${list.length} foto(s) subidas por usuarios sin mejorar. Recorta el fondo, corrige color y da nitidez. La foto original se conserva.`}
          </span>
        </div>
        {!done.length && <button type="button" className="btn" disabled={running} onClick={run}>{running ? "Mejorando…" : `Mejorar ${list.length} portada(s)`}</button>}
      </div>
      {done.length > 0 && (
        <div className="enh-grid">
          {done.map((d, k) => (
            <div key={d.b.id} className="enh">
              <div className="enh-pair">
                <div><BookCover title={d.b.title} author={d.b.author} url={d.before} /><small>Antes</small></div>
                {d.after && <div><BookCover title={d.b.title} author={d.b.author} url={d.after} /><small>Después</small></div>}
              </div>
              <b title={d.b.title}>{d.b.title}</b>
              {d.error ? <span className="error" style={{ fontSize: 12 }}>{d.error}</span>
                : d.undone ? <span className="muted" style={{ fontSize: 12 }}>Se restauró la original</span>
                : <button type="button" className="linkbtn" style={{ fontSize: 12, alignSelf: "flex-start" }} onClick={() => undo(k)}>Deshacer</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
