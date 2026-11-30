"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { extFor, optimizeImage } from "@/lib/image";
import BookCover from "@/components/BookCover";
import CoverEditor from "@/components/CoverEditor";
import OwnerPicker, { type Owner } from "./OwnerPicker";
import InstagramPost from "./InstagramPost";
import GenreTag from "@/components/GenreTag";
import { CONDITIONS, CONDITION_INFO, GENRES, fmtD } from "@/lib/constants";
import { bookKey, bookPath } from "@/lib/share";

export type AdminBook = {
  id: string; title: string; author: string; cover_url: string | null; genre: string; condition: string; status: string;
  description: string | null; created_at: string; owner_id: string; owner_name: string; owner_email: string | null; requests: number; views?: number; views_7d?: number; ig_posted_at?: string | null; ig_permalink?: string | null; fb_posted_at?: string | null; fb_permalink?: string | null;
};
const LABEL: Record<string, string> = { disponible: "Disponible", reservado: "Reservado", entregado: "Entregado", retirado: "Retirado" };

export default function BookAdminCard({ b, adminId, compact = false }: { b: AdminBook; adminId: string; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "remove" | "ig">("view");
  const [f, setF] = useState({ title: b.title, author: b.author, genre: b.genre, condition: b.condition, cover: b.cover_url ?? "", description: b.description ?? "" });
  const [reason, setReason] = useState("");
  const startOwner: Owner = { id: b.owner_id, name: b.owner_name, email: b.owner_email };
  const [owner, setOwner] = useState<Owner>(startOwner);
  const canChangeOwner = b.status === "disponible" || b.status === "retirado";
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const [editing, setEditing] = useState<string | null>(null);

  async function upload(file?: File | Blob, autosave = false) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setMsg({ ok: false, t: "La portada debe ser una imagen." });
    if (file.size > 20 * 1024 * 1024) return setMsg({ ok: false, t: "La imagen debe pesar menos de 20 MB." });
    setBusy(true); setMsg(null);
    const sb = createClient();
    const body = file instanceof File ? await optimizeImage(file, { maxSide: 1200, quality: 0.82 }) : file;
    const path = `${adminId}/admin-${b.id}-${Date.now()}.${extFor(body)}`;
    const { error } = await sb.storage.from("portadas").upload(path, body, { contentType: body.type, cacheControl: "31536000" });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: "No se pudo subir la imagen." });
    const url = sb.storage.from("portadas").getPublicUrl(path).data.publicUrl;
    setF((cur) => ({ ...cur, cover: url }));
    if (!autosave) return setMsg({ ok: true, t: "Portada cargada. Pulsa Guardar cambios." });
    // Recorte/giro: la portada se guarda al instante (con los datos que ya tiene el libro)
    setBusy(true);
    const { error: e2 } = await sb.rpc("admin_update_book", {
      p_book: b.id, p_title: b.title, p_author: b.author, p_genre: b.genre, p_condition: b.condition, p_cover_url: url, p_description: b.description ?? "",
    });
    setBusy(false);
    if (e2) return setMsg({ ok: false, t: e2.message });
    setMsg({ ok: true, t: "Portada guardada." });
    router.refresh();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = await createClient().rpc("admin_update_book", {
      p_book: b.id, p_title: f.title, p_author: f.author, p_genre: f.genre, p_condition: f.condition, p_cover_url: f.cover, p_description: f.description,
    });
    if (error) { setBusy(false); return setMsg({ ok: false, t: error.message }); }
    if (owner.id !== b.owner_id) {
      const { error: e2 } = await createClient().rpc("admin_set_book_owner", { p_book: b.id, p_owner: owner.id });
      if (e2) { setBusy(false); return setMsg({ ok: false, t: `Datos guardados, pero no se cambió el donante: ${e2.message}` }); }
    }
    setBusy(false);
    setMode("view"); setMsg({ ok: true, t: owner.id !== b.owner_id ? `Cambios guardados. Nuevo donante: ${owner.name}.` : "Cambios guardados." });
    router.refresh();
  }

  async function remove() {
    setBusy(true); setMsg(null);
    const { data, error } = await createClient().rpc("admin_remove_book", { p_book: b.id, p_reason: reason });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: error.message });
    setMode("view"); setMsg({ ok: true, t: data === "eliminado" ? "Libro eliminado." : "Libro retirado del catálogo." });
    router.refresh();
  }

  if (compact && !open) {
    const v = b.views ?? 0;
    return (
      <div className="brow" role="button" tabIndex={0} onClick={() => setOpen(true)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(true); }} title="Abrir para editar o publicar">
        <div className="bc"><BookCover title={b.title} author={b.author} url={b.cover_url} /></div>
        <div className="bt"><b>{b.title}</b><span className="muted">{b.author}</span></div>
        <span className="bg"><GenreTag genre={b.genre} /></span>
        <span className="bcond muted">{b.condition}</span>
        <span className="bv" title={`${v} visitas · ${b.views_7d ?? 0} esta semana`}>{v}{b.views_7d ? <span className="muted"> ({b.views_7d})</span> : null}</span>
        <span className="bd muted" title={b.owner_email ?? ""}>{b.owner_name || "—"}</span>
        <span className="bf muted">{fmtD(b.created_at)}</span>
        <span className="bs">{b.ig_posted_at && <span title="Publicado en Instagram">IG</span>}{b.fb_posted_at && <span title="Publicado en Facebook">FB</span>}<span className={`chip s-${b.status}`}>{LABEL[b.status] ?? b.status}</span></span>
      </div>
    );
  }

  return (
    <div className="panel stack" style={{ gap: 12 }}>
      {compact && <button type="button" className="linkbtn" style={{ alignSelf: "flex-end", fontSize: 13 }} onClick={() => { setOpen(false); setMode("view"); setMsg(null); }}>Cerrar ✕</button>}
      <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap", gap: 14 }}>
        <div style={{ width: 64, flex: "none" }}><BookCover title={f.title} author={f.author} url={mode === "edit" ? f.cover || null : b.cover_url} /></div>
        <div className="stack" style={{ gap: 4, minWidth: 0, flex: 1 }}>
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <b style={{ overflowWrap: "anywhere" }}>{b.title}</b>
            <span className={`chip s-${b.status}`}>{LABEL[b.status] ?? b.status}</span>
          </div>
          <span className="muted" style={{ fontSize: 14 }}>{b.author} · {b.condition}</span>
          <div className="row" style={{ gap: 6 }}>
            <GenreTag genre={b.genre} />
            <span className="views" title="Visitas a la página del libro y aperturas de su reseña en el catálogo">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
              {b.views ?? 0} visita{(b.views ?? 0) === 1 ? "" : "s"}{b.views_7d ? <span className="muted"> · {b.views_7d} esta semana</span> : null}
            </span>
            {!b.description && <span className="muted" style={{ fontSize: 12 }}>Sin reseña</span>}
          </div>
          <span className="muted" style={{ fontSize: 12.5 }}>Donante: {b.owner_name || "—"}{b.owner_email ? ` · ${b.owner_email}` : ""} · Publicado el {fmtD(b.created_at)}{b.requests ? ` · ${b.requests} pedido(s)` : ""}</span>
        </div>
      </div>

      {mode === "view" && (
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn sm ghost" onClick={() => { setMode("edit"); setMsg(null); }}>Editar</button>
          {b.status === "disponible" && <button type="button" className="btn sm ghost" style={{ color: "var(--bad)" }} onClick={() => { setMode("remove"); setMsg(null); }}>Retirar del catálogo</button>}
          {b.status === "disponible" && <Link className="btn sm ghost" href={bookPath(bookKey(b.title, b.author))} target="_blank">Ver página ↗</Link>}
          {b.status === "disponible" && (!b.ig_posted_at || !b.fb_posted_at) && <button type="button" className="btn sm ghost" onClick={() => { setMode("ig"); setMsg(null); }}>📣 Publicar en redes</button>}
          {b.ig_posted_at && <a className="btn sm ghost" href={b.ig_permalink ?? "#"} target="_blank" rel="noopener noreferrer">✓ Instagram ↗</a>}
          {b.fb_posted_at && <a className="btn sm ghost" href={b.fb_permalink ?? "#"} target="_blank" rel="noopener noreferrer">✓ Facebook ↗</a>}
        </div>
      )}

      {editing && <CoverEditor src={editing} onClose={() => setEditing(null)} onDone={(blob) => { setEditing(null); upload(blob, true); }} />}
      {mode === "edit" && (
        <form className="stack" onSubmit={save}>
          <div className="grid2">
            <label>Título<input required maxLength={160} value={f.title} onChange={set("title")} /></label>
            <label>Autor<input required maxLength={120} value={f.author} onChange={set("author")} /></label>
            <label>Género<select value={f.genre} onChange={set("genre")}>{GENRES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label>Estado del libro<select value={f.condition} onChange={set("condition")}>{(CONDITIONS.includes(f.condition) ? CONDITIONS : [f.condition, ...CONDITIONS]).map((c) => <option key={c}>{c}</option>)}</select>
              <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{CONDITION_INFO[f.condition]}</span></label>
          </div>
          {canChangeOwner
            ? <OwnerPicker value={owner} onChange={setOwner} />
            : <span className="muted" style={{ fontSize: 13 }}>El donante no se puede cambiar porque el libro está {b.status === "reservado" ? "reservado" : "entregado"}.</span>}
          {owner.id !== b.owner_id && <p className="note" style={{ margin: 0 }}>Al guardar, el donante pasará a ser <b>{owner.name}</b> y el recojo será en su dirección principal. <button type="button" className="linkbtn" onClick={() => setOwner(startOwner)}>Deshacer</button></p>}
          <label>Portada (enlace)
            <input type="url" value={f.cover} onChange={set("cover")} placeholder="https://… (vacío = sin portada)" />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <label className="btn sm ghost" style={{ cursor: "pointer" }}>{busy ? "Subiendo…" : "Subir otra foto"}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {f.cover && <button type="button" className="btn sm ghost" onClick={() => setEditing(f.cover)}>✂️ Recortar o girar</button>}
            {f.cover && <button type="button" className="btn sm ghost" onClick={() => setF({ ...f, cover: "" })}>Quitar portada</button>}
          </div>
          <label>Reseña<textarea rows={5} maxLength={2000} value={f.description} onChange={set("description")} placeholder="Vacío = se buscará una automáticamente" /></label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm" disabled={busy}>{busy ? "Guardando…" : "Guardar cambios"}</button>
            <button type="button" className="btn sm ghost" disabled={busy} onClick={() => { setMode("view"); setOwner(startOwner); setF({ title: b.title, author: b.author, genre: b.genre, condition: b.condition, cover: b.cover_url ?? "", description: b.description ?? "" }); setMsg(null); }}>Cancelar</button>
          </div>
        </form>
      )}

      {mode === "ig" && <InstagramPost b={b} onClose={() => setMode("view")} />}
      {mode === "remove" && (
        <div className="stack" style={{ gap: 8 }}>
          <label>Motivo (se le envía al donante por correo, opcional)
            <textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: la foto no muestra el libro / contenido inapropiado" />
          </label>
          <span className="muted" style={{ fontSize: 13 }}>{b.requests ? "Tiene pedidos anteriores: quedará como retirado para conservar el historial." : "No tiene pedidos: se eliminará por completo."} Esta acción no se puede deshacer.</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm danger" disabled={busy} onClick={remove}>{busy ? "Retirando…" : "Sí, retirar"}</button>
            <button type="button" className="btn sm ghost" disabled={busy} onClick={() => setMode("view")}>Cancelar</button>
          </div>
        </div>
      )}
      {msg && <p className={msg.ok ? "note" : "error"} style={{ margin: 0 }}>{msg.t}</p>}
    </div>
  );
}
