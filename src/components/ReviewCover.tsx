"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import ConditionBox from "./ConditionBox";
import BookCover from "./BookCover";
import GenreTag from "./GenreTag";
import { isSpanish } from "@/lib/lang";
import ShareButtons from "./ShareButtons";
import Interest from "./Interest";
import { trackBookView } from "@/lib/views";
import { bookKey } from "@/lib/share";

type Props = { title: string; author: string; url: string | null; tag?: string; condition?: string; genre?: string; description?: string | null; requestHref?: string | null; shareUrl?: string; autoOpen?: boolean; hideTrigger?: boolean; pageHref?: string; views7d?: number; views?: number };

/** Portada clicable del catálogo: abre un modal con la reseña del libro. */
export default function ReviewCover({ title, author, url, tag, condition, genre, description, requestHref, shareUrl, autoOpen = false, hideTrigger = false, pageHref, views7d = 0, views = 0 }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Reseñas guardadas en otro idioma se reemplazan por la versión en español
  const [text, setText] = useState<string | null>(description && isSpanish(description) ? description : null);
  const [state, setState] = useState<"idle" | "loading" | "none">("idle");

  function open() {
    ref.current?.showModal();
    trackBookView(bookKey(title, author));
    if (text || state !== "idle") return;
    // Libros publicados sin reseña: la buscamos al abrir
    setState("loading");
    fetch(`/api/summary?v=2&title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`)
      .then((r) => r.json())
      .then((j: { summary: string | null }) => { if (j.summary) { setText(j.summary); setState("idle"); } else setState("none"); })
      .catch(() => setState("none"));
  }

  // Enlace compartido (/?libro=…): abre la reseña al cargar
  useEffect(() => { if (autoOpen) open(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onClick = (e: MouseEvent) => { if (e.target === d) d.close(); }; // clic fuera del contenido
    d.addEventListener("click", onClick);
    return () => d.removeEventListener("click", onClick);
  }, []);

  return (
    <>
      {!hideTrigger && <button type="button" className="cover-btn" onClick={open} aria-label={`Leer la reseña de ${title}`}>
        <BookCover title={title} author={author} url={url} tag={tag} />
        <span className="cover-hint" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z" /><path d="M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z" /></svg>
          Toca para leer la reseña
        </span>
      </button>}
      <dialog ref={ref} className="review-modal" aria-label={`Reseña de ${title}`}>
        <div className="rm-body">
          <button type="button" className="rm-close" onClick={() => ref.current?.close()} aria-label="Cerrar">×</button>
          <div className="rm-head">
            <div className="rm-cover"><BookCover title={title} author={author} url={url} /></div>
            <div className="stack" style={{ gap: 6, minWidth: 0 }}>
              <h3 style={{ margin: 0 }}>{title}</h3>
              <span className="muted">{author}</span>
              {genre && <div><GenreTag genre={genre} /></div>}
              <Interest week={views7d} total={views} />
              {pageHref && <Link href={pageHref} style={{ fontSize: 14 }}>Ver página del libro →</Link>}
            </div>
          </div>
          {(condition ?? tag) && <ConditionBox condition={(condition ?? tag)!} />}
          <div className="rm-text">
            {text ? text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)
              : state === "loading" ? <p className="muted">Buscando la reseña…</p>
              : <p className="muted">Aún no tenemos una reseña de este libro.</p>}
          </div>
          {shareUrl && (
            <div className="rm-share">
              <span className="muted" style={{ fontSize: 13 }}>¿Conoces a alguien a quien le gustaría?</span>
              <ShareButtons small url={shareUrl} label="Compartir" text={`Mira "${title}" de ${author} en Sitisbooks, la comunidad para intercambiar libros en Lima 📚`} />
            </div>
          )}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cerrar</button>
            {requestHref ? <Link className="btn" href={requestHref}>Pedir este libro</Link> : <span className="chip s-disponible">Tu libro</span>}
          </div>
        </div>
      </dialog>
    </>
  );
}
