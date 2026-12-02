"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { contactViolation } from "@/lib/constants";
import { extFor, improveCover, optimizeImage } from "@/lib/image";
import { identifyCover } from "@/lib/identify";
import BookCover from "@/components/BookCover";
import CoverEditor from "@/components/CoverEditor";

type Sug = { url: string; title: string; author: string; year?: string; source?: string };

/** Agregar un libro a la lista de deseos, con sugerencias de título y portada. */
export default function WishForm({ full }: { full: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [cover, setCover] = useState<string | null>(null);
  const [sugs, setSugs] = useState<Sug[]>([]);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const typed = useRef(false);
  const req = useRef(0);
  const [cands, setCands] = useState<Sug[] | null>(null);
  const [searching, setSearching] = useState(false);
  const lastQuery = useRef("");
  const [own, setOwn] = useState(false); // portada subida por el usuario
  const [editing, setEditing] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [ai, setAi] = useState<"" | "busy" | "ok" | "fail">("");
  const fieldsRef = useRef({ title, author });
  fieldsRef.current = { title, author };

  async function identify(blob: Blob) {
    setAi("busy");
    const r = await identifyCover(blob);
    if (!r || !r.found) { setAi("fail"); return r; }
    const cur = fieldsRef.current;
    if (!cur.title.trim()) setTitle(r.title);
    if (!cur.author.trim() && r.author) setAuthor(r.author);
    setAi("ok");
    return r;
  }

  // Foto: la IA identifica el libro y ubica la portada; se recorta, gira y mejora antes de subirla
  async function pick(f?: File) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Sube una imagen (JPG, PNG o WebP).");
    if (f.size > 20 * 1024 * 1024) return setError("La imagen debe pesar menos de 20 MB.");
    setError(""); setUploading(true);
    const base = await optimizeImage(f, { maxSide: 1600, quality: 0.9 });
    const r = await identify(base);
    await upload(await improveCover(base, r ?? null), true);
  }

  async function upload(blob: Blob, ready = false) {
    setUploading(true); setError("");
    try {
      const sb = createClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error();
      const body = ready ? blob : await optimizeImage(blob, { maxSide: 1200, quality: 0.85, enhance: true });
      const path = `${user.id}/deseo-${crypto.randomUUID()}-ai.${extFor(body)}`;
      const { error } = await sb.storage.from("portadas").upload(path, body, { contentType: body.type, cacheControl: "31536000" });
      if (error) throw error;
      setCover(sb.storage.from("portadas").getPublicUrl(path).data.publicUrl);
      setOwn(true); setSugs([]); setOpen(false);
    } catch { setError("No pudimos subir la foto. Inténtalo de nuevo."); }
    setUploading(false);
  }

  // Portadas: busca sola cuando hay título y autor (igual que en Donar)
  useEffect(() => {
    const t = title.trim(), a = author.trim();
    const key = `${t}|${a}`;
    if (cover || t.length < 2 || a.length < 2 || contactViolation(t) || contactViolation(a) || key === lastQuery.current) return;
    const timer = setTimeout(async () => {
      lastQuery.current = key;
      setSearching(true); setCands(null);
      try {
        const j = await fetch(`/api/covers?title=${encodeURIComponent(t)}&author=${encodeURIComponent(a)}`).then((r) => r.json());
        if (lastQuery.current === key) setCands((j.candidates ?? []).slice(0, 8));
      } catch { if (lastQuery.current === key) setCands([]); }
      if (lastQuery.current === key) setSearching(false);
    }, 800);
    return () => clearTimeout(timer);
  }, [title, author, cover]);

  useEffect(() => {
    const q = title.trim();
    if (!typed.current || q.length < 3) { setSugs([]); return; }
    const n = ++req.current;
    const t = setTimeout(async () => {
      try {
        const j = await fetch(`/api/covers?suggest=1&title=${encodeURIComponent(q)}`).then((r) => r.json());
        if (n === req.current) { setSugs(j.candidates ?? []); setIdx(-1); setOpen(true); }
      } catch { /* sin sugerencias */ }
    }, 350);
    return () => clearTimeout(t);
  }, [title]);

  function choose(s: Sug) {
    typed.current = false; req.current++;
    setTitle(s.title.slice(0, 160)); setAuthor(s.author.slice(0, 120)); setCover(s.url);
    lastQuery.current = `${s.title.trim()}|${s.author.trim()}`;
    setCands([s]); setSugs([]); setOpen(false); setError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err = contactViolation(title) ? `El título ${contactViolation(title)}` : contactViolation(author) ? `El autor ${contactViolation(author)}` : "";
    if (err) { setError(err + "."); return; }
    setBusy(true); setError("");
    const { error } = await createClient().rpc("add_wish", { p_title: title, p_author: author, p_cover_url: cover });
    setBusy(false);
    if (error) { setError(error.message); return; }
    setTitle(""); setAuthor(""); setCover(null); setOwn(false); setAi(""); setCands(null); lastQuery.current = "";
    router.refresh();
  }

  if (full) return <p className="note">Tu lista está completa (5 libros). Quita uno para agregar otro.</p>;

  return (
    <form className="stack" onSubmit={submit} style={{ gap: 10 }}>
      <div className="grid2">
        <label className="ac">Título
          <input required maxLength={160} autoComplete="off" value={title} placeholder="Ej. Cien años de soledad"
            onChange={(e) => { typed.current = !own; setTitle(e.target.value); if (!own) setCover(null); }}
            onBlur={() => setOpen(false)} onFocus={() => sugs.length && setOpen(true)}
            onKeyDown={(e) => {
              if (!open || !sugs.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => (i + 1) % sugs.length); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => (i <= 0 ? sugs.length - 1 : i - 1)); }
              else if (e.key === "Enter" && idx >= 0) { e.preventDefault(); choose(sugs[idx]); }
              else if (e.key === "Escape") setOpen(false);
            }} />
          {open && sugs.length > 0 && (
            <ul className="ac-list" role="listbox">
              {sugs.map((s, i) => (
                <li key={s.url} role="option" aria-selected={i === idx} onMouseDown={(e) => { e.preventDefault(); choose(s); }} onMouseEnter={() => setIdx(i)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.url.replace("/600x600bb.", "/100x100bb.")} alt="" />
                  <span><b>{s.title}</b><small>{s.author}{s.year ? ` · ${s.year}` : ""}</small></span>
                </li>
              ))}
            </ul>
          )}
        </label>
        <label>Autor<input required maxLength={120} value={author} onChange={(e) => { setAuthor(e.target.value); if (!own) setCover(null); }} /></label>
      </div>
      {cover ? (
        <div className="row" style={{ alignItems: "center", flexWrap: "nowrap" }}>
          <div style={{ width: 64, flex: "none" }}><BookCover title={title || "Sin título"} url={cover} /></div>
          <div className="stack" style={{ gap: 6 }}>
            <b style={{ fontSize: 14 }}>{own ? "Tu foto de portada" : "Portada elegida"}</b>
            {own && <button type="button" className="linkbtn" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(cover)}>✂️ Recortar o girar</button>}
            <button type="button" className="linkbtn" style={{ alignSelf: "flex-start" }} onClick={() => { setCover(null); setOwn(false); lastQuery.current = ""; }}>Cambiar portada</button>
          </div>
        </div>
      ) : searching ? (
        <p className="muted" style={{ margin: 0 }}>Buscando portadas…</p>
      ) : cands ? (
        cands.length > 0 ? (
          <div className="stack" style={{ gap: 8 }}>
            <b style={{ fontSize: 14 }}>Elige la portada (opcional)</b>
            <div className="covers">
              {cands.map((c) => (
                <button type="button" key={c.url} aria-pressed={cover === c.url} onClick={() => setCover(c.url)}>
                  <BookCover title={c.title} url={c.url} />
                  <small>{c.title}{c.author ? <><br />{c.author}</> : null}</small>
                </button>
              ))}
            </div>
          </div>
        ) : <p className="muted" style={{ margin: 0 }}>No encontramos portadas. Puedes agregarlo igual.</p>
      ) : (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Escribe el título y el autor: buscaremos la portada automáticamente.</p>
      )}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/heif" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {!cover && (
        <button type="button" className="btn sm ghost" style={{ alignSelf: "flex-start" }} disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? "Subiendo foto…" : cands && cands.length > 0 ? "¿No es ninguna? Sube una foto de la portada" : "📷 Subir foto de la portada"}
        </button>
      )}
      {editing && <CoverEditor src={editing} onClose={() => setEditing(null)} onDone={(b) => { setEditing(null); upload(b); }} />}
      {ai === "busy" && <p className="muted" style={{ margin: 0, fontSize: 13 }}>✨ Identificando el libro y mejorando tu foto con IA…</p>}
      {ai === "ok" && <p className="note" style={{ margin: 0 }}>✨ Mejoramos tu foto y completamos el título y el autor con IA. Revisa que sean correctos.</p>}
      {ai === "fail" && <p className="muted" style={{ margin: 0, fontSize: 13 }}>No pudimos reconocer el libro. Escribe el título y el autor.</p>}
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy || uploading} style={{ alignSelf: "flex-start" }}>{busy ? "Agregando…" : "Agregar a mi lista"}</button>
    </form>
  );
}
