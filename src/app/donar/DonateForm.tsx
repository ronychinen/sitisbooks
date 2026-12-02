"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { extFor, improveCover, optimizeImage } from "@/lib/image";
import { identifyCover } from "@/lib/identify";
import { CONDITIONS, CONDITION_INFO, GENRES, contactViolation } from "@/lib/constants";
import BookCover from "@/components/BookCover";
import AddressSelect from "@/components/AddressSelect";
import ShareButtons from "@/components/ShareButtons";
import CoverScan from "./CoverScan";
import CoverEditor from "@/components/CoverEditor";
import { bookKey, bookShareUrl } from "@/lib/share";
import type { Address } from "@/lib/constants";

type Candidate = { url: string; source: string; title: string; author: string; year?: string };
type CoverChoice = { kind: "none" } | { kind: "url"; url: string } | { kind: "upload"; url: string };

export default function DonateForm({ addresses, initial, refCode = null }: { addresses: Address[]; initial?: { title: string; author: string; cover: string | null }; refCode?: string | null }) {
  const supabase = createClient();
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [author, setAuthor] = useState(initial?.author ?? "");
  const [genre, setGenre] = useState("");
  const [condition, setCondition] = useState("");
  const [addressId, setAddressId] = useState(addresses[0]?.id ?? "");
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // Desde la lista de deseos llega con portada: se usa tal cual (se puede cambiar)
  const [cover, setCover] = useState<CoverChoice | null>(initial?.cover ? { kind: "url", url: initial.cover } : null);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);   // URL de la foto que se está recortando
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [doneKey, setDoneKey] = useState("");
  // Reseña: se busca sola al confirmar la portada; el usuario puede editarla
  const [summary, setSummary] = useState("");
  const [summaryState, setSummaryState] = useState<"idle" | "loading" | "found" | "none">("idle");
  const summaryEdited = useRef(false);
  const summaryFor = useRef("");
  const aiSummary = useRef(""); // reseña escrita por la IA a partir de la foto
  useEffect(() => {
    if (!cover || title.trim().length < 2) return;
    const key = `${title.trim()}|${author.trim()}`;
    if (summaryFor.current === key || summaryEdited.current) return;
    summaryFor.current = key;
    if (aiSummary.current) { setSummary(aiSummary.current); setSummaryState("found"); return; }
    setSummaryState("loading");
    const ctrl = new AbortController();
    fetch(`/api/summary?v=2&title=${encodeURIComponent(title.trim())}&author=${encodeURIComponent(author.trim())}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((j: { summary: string | null }) => {
        if (summaryEdited.current) return;
        if (j.summary) { setSummary(j.summary); setSummaryState("found"); } else { setSummary(""); setSummaryState("none"); }
      })
      .catch(() => { if (!ctrl.signal.aborted) setSummaryState("none"); });
    return () => ctrl.abort();
  }, [cover, title, author]);
  const lastQuery = useRef(initial?.cover ? `${initial.title.trim()}|${initial.author.trim()}` : "");
  const [sugs, setSugs] = useState<Candidate[]>([]);
  const [sugOpen, setSugOpen] = useState(false);
  const [sugIdx, setSugIdx] = useState(-1);
  const sugReq = useRef(0);
  const typedTitle = useRef(false);

  const titleErr = title.trim() ? contactViolation(title) : null;
  const authorErr = author.trim() ? contactViolation(author) : null;

  // Si la portada vino del escaneo (foto del usuario o libro identificado), no se vuelve a preguntar
  const scanned = useRef(false);
  const [ai, setAi] = useState<"" | "busy" | "ok" | "fail">("");
  const fieldsRef = useRef({ title, author, genre });
  fieldsRef.current = { title, author, genre };

  // IA: identifica título, autor y género desde la foto; solo llena lo que esté vacío
  async function identify(blob: Blob) {
    setAi("busy");
    const r = await identifyCover(blob);
    if (!r || !r.found) { setAi("fail"); return r; }
    const cur = fieldsRef.current;
    if (r.summary && !summaryEdited.current) { aiSummary.current = r.summary; summaryFor.current = ""; }
    if (!cur.title.trim()) setTitle(r.title);
    if (!cur.author.trim() && r.author) setAuthor(r.author);
    if (!cur.genre && r.genre) setGenre(r.genre);
    setAi("ok");
    return r;
  }

  async function search() {
    if (titleErr || authorErr) return;
    if (scanned.current) return;
    const key = `${title.trim()}|${author.trim()}`;
    if (title.trim().length < 2 || key === lastQuery.current) return;
    lastQuery.current = key;
    setSearching(true); setCandidates(null); setPicked(null); setCover(null);
    try {
      const r = await fetch(`/api/covers?title=${encodeURIComponent(title.trim())}&author=${encodeURIComponent(author.trim())}`);
      const j = await r.json();
      setCandidates(j.candidates ?? []);
    } catch { setCandidates([]); }
    setSearching(false);
  }

  // Busca sola cuando el usuario deja de escribir título y autor
  useEffect(() => {
    if (title.trim().length < 2 || author.trim().length < 2 || titleErr || authorErr) return;
    const t = setTimeout(search, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, author]);

  // Sugerencias de títulos mientras se escribe
  useEffect(() => {
    const q = title.trim();
    // Con foto propia de portada no se sugieren libros: título y autor se escriben a mano
    if (scanned.current || !typedTitle.current || q.length < 3 || titleErr) { setSugs([]); return; }
    const id = ++sugReq.current;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/covers?suggest=1&title=${encodeURIComponent(q)}`);
        const j = await r.json();
        if (id !== sugReq.current) return;
        setSugs(j.candidates ?? []); setSugIdx(-1); setSugOpen(true);
      } catch { if (id === sugReq.current) setSugs([]); }
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  function chooseSuggestion(s: Candidate) {
    const t = contactViolation(s.title) ? title.trim() : s.title.trim().slice(0, 160);
    const a = s.author && !contactViolation(s.author) ? s.author.trim().slice(0, 120) : author.trim();
    typedTitle.current = false; sugReq.current++; scanned.current = false;
    setSugOpen(false); setSugs([]);
    setTitle(t); setAuthor(a); setDone("");
    lastQuery.current = `${t}|${a}`;
    setCover(null);
    setCandidates([s, ...sugs.filter((c) => c.url !== s.url && c.author === s.author)]);
    setPicked(s.url);
  }

  function onTitleKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!sugOpen || !sugs.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSugIdx((i) => (i + 1) % sugs.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSugIdx((i) => (i <= 0 ? sugs.length - 1 : i - 1)); }
    else if (e.key === "Enter" && sugIdx >= 0) { e.preventDefault(); chooseSuggestion(sugs[sugIdx]); }
    else if (e.key === "Escape") setSugOpen(false);
  }

  // Al elegir una portada, completa el autor con el de esa edición (sin relanzar la búsqueda)
  function pick(c: Candidate) {
    setPicked(c.url);
    const a = c.author.trim().slice(0, 120);
    if (a && !contactViolation(a)) {
      lastQuery.current = `${title.trim()}|${a}`;
      setAuthor(a);
    }
  }

  async function upload(file: File | Blob, ready = false) {
    if (!file.type.startsWith("image/")) { setError("Sube una imagen (JPG o PNG)."); return; }
    if (file.size > 20 * 1024 * 1024) { setError("La imagen pesa más de 20 MB."); return; }
    setUploading(true); setError("");
    const { data: { user } } = await supabase.auth.getUser();
    const body = ready ? file : await optimizeImage(file, { maxSide: 1200, quality: 0.85, enhance: true });
    const path = `${user!.id}/${crypto.randomUUID()}-ai.${extFor(body)}`;
    const { error } = await supabase.storage.from("portadas").upload(path, body, { contentType: body.type, cacheControl: "31536000" });
    setUploading(false);
    if (error) { scanned.current = false; setError("No pudimos subir la foto. Inténtalo de nuevo."); return; }
    const { data } = supabase.storage.from("portadas").getPublicUrl(path);
    setCover({ kind: "upload", url: data.publicUrl });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (titleErr || authorErr) { setError("Corrige el título o el autor antes de publicar."); return; }
    if (!cover) { setError("Confirma la portada o elige publicar sin portada."); return; }
    setBusy(true); setError("");
    const base = {
      p_title: title, p_author: author, p_cover_url: cover.kind === "none" ? "" : cover.url,
      p_genre: genre, p_condition: condition, p_address: addressId || null,
    };
    let { error } = await supabase.rpc("publish_book", { ...base, p_description: summary.trim() || null });
    if (error?.code === "PGRST202") ({ error } = await supabase.rpc("publish_book", base)); // base de datos aún sin actualizar
    setBusy(false);
    if (error) { setError(error.message || "No pudimos publicar el libro. Inténtalo de nuevo."); return; }
    setDone(title); setDoneKey(bookKey(title, author));
    setTitle(""); setAuthor(""); setGenre(""); setCondition(""); setAi("");
    setCandidates(null); setPicked(null); setCover(null); lastQuery.current = ""; scanned.current = false;
    setSummary(""); setSummaryState("idle"); summaryEdited.current = false; summaryFor.current = ""; aiSummary.current = "";
    typedTitle.current = false; setSugs([]); setSugOpen(false);
    router.refresh();
  }

  // Foto de la portada tomada por el usuario: queda como portada confirmada (no se busca otra)
  async function onPhoto(blob: Blob) {
    setDone(""); setError("");
    scanned.current = true; sugReq.current++; setSugs([]); setSugOpen(false);
    setCandidates(null); setPicked(null);
    aiSummary.current = "";
    setUploading(true);
    // La IA identifica el libro y ubica la portada; con eso se recorta, gira y mejora la foto antes de subirla
    const r = await identify(blob);
    const improved = await improveCover(blob, r ?? null);
    await upload(improved, true);
  }

  const coverUrl = cover && cover.kind !== "none" ? cover.url : null;
  // Con foto propia (o subiéndose) no se muestran sugerencias de libros
  const ownPhoto = uploading || cover?.kind === "upload" || scanned.current;
  const showSugs = !ownPhoto && sugOpen && sugs.length > 0;

  return (
    <form className="stack" onSubmit={submit}>
      {done && (
        <div className="note stack" style={{ gap: 10 }}>
          <span>Publicaste “{done}”. Ya aparece en el catálogo. Compártelo para que encuentre lector más rápido:</span>
          <ShareButtons small url={bookShareUrl(doneKey, refCode)} text={`Acabo de donar "${done}" en Sitisbooks 📚 Si te interesa, pídelo aquí:`} />
        </div>
      )}
      <CoverScan onPhoto={onPhoto} busy={uploading} />
      {editing && <CoverEditor src={editing} onClose={() => setEditing(null)} onDone={(b) => { setEditing(null); scanned.current = true; upload(b); }} />}
      <div className="grid2">
        <label className="ac">Título<input id="title" name="book-title" required maxLength={160} autoComplete="off" role="combobox" aria-expanded={showSugs} aria-controls="title-sugs" aria-invalid={!!titleErr} value={title}
            onChange={(e) => { typedTitle.current = true; setTitle(e.target.value); setDone(""); }}
            onKeyDown={(e) => { if (!ownPhoto) onTitleKey(e); }} onFocus={() => !ownPhoto && sugs.length && setSugOpen(true)}
            onBlur={() => { setSugOpen(false); search(); }} />
          {showSugs && (
            <ul className="ac-list" id="title-sugs" role="listbox">
              {sugs.map((s, i) => (
                <li key={s.url} role="option" aria-selected={i === sugIdx} onMouseDown={(e) => { e.preventDefault(); chooseSuggestion(s); }} onMouseEnter={() => setSugIdx(i)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.url.replace("/600x600bb.", "/100x100bb.")} alt="" />
                  <span><b>{s.title}</b><small>{s.author}{s.year ? ` · ${s.year}` : ""}</small></span>
                </li>
              ))}
            </ul>
          )}
          {titleErr && <span className="error">El título {titleErr}.</span>}</label>
        <label>Autor<input id="author" name="book-author" required maxLength={120} autoComplete="off" aria-invalid={!!authorErr} value={author} onChange={(e) => setAuthor(e.target.value)} onBlur={search} />
          {authorErr && <span className="error">El autor {authorErr}.</span>}</label>
      </div>
      {ai === "busy" && <p className="muted" style={{ margin: 0, fontSize: 13 }}>✨ Identificando el libro y mejorando tu foto con IA…</p>}
      {ai === "ok" && <p className="note" style={{ margin: 0 }}>✨ Mejoramos tu foto y completamos los datos con IA. Revisa que el título, el autor y el género sean correctos.</p>}
      {ai === "fail" && <p className="muted" style={{ margin: 0, fontSize: 13 }}>No pudimos reconocer el libro. Escribe el título y el autor.</p>}

      {/* Paso de portada */}
      {cover ? (
        <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
          <div style={{ width: 96, flex: "none" }}><BookCover title={title || "Sin título"} author={author} url={coverUrl} /></div>
          <div className="stack" style={{ gap: 8 }}>
            <b>{cover.kind === "none" ? "Se publicará sin portada" : "Portada confirmada"}</b>
            {cover.kind === "upload" && <button type="button" className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(cover.url)}>✂️ Recortar o girar foto</button>}
            <button type="button" className="linkbtn" onClick={() => { scanned.current = false; lastQuery.current = ""; setCover(null); search(); }}>Cambiar portada</button>
          </div>
        </div>
      ) : null}
      {cover && (
        <label>Reseña breve <span className="muted" style={{ fontWeight: 400 }}>(opcional · se muestra al tocar la portada en el catálogo)</span>
          <textarea rows={5} maxLength={2000} value={summary}
            placeholder={summaryState === "loading" ? "Buscando una reseña del libro…" : "Cuenta de qué trata el libro en pocas líneas."}
            onChange={(e) => { summaryEdited.current = true; setSummary(e.target.value); }} />
          {summaryState === "found" && !summaryEdited.current && <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>✨ La completamos automáticamente. Revísala y edítala si hace falta.</span>}
          {summaryState === "none" && !summary && <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>No encontramos una reseña para este libro. Puedes escribir una corta.</span>}
        </label>
      )}
      {cover ? null : uploading ? (
        <p className="muted">Subiendo tu foto de portada…</p>
      ) : searching ? (
        <p className="muted">Buscando portadas…</p>
      ) : candidates ? (
        <div className="stack" style={{ gap: 10 }}>
          {candidates.length > 0 ? (
            <>
              <b>¿Cuál es la portada de tu libro?</b>
              <div className="covers">
                {candidates.map((c) => (
                  <button type="button" key={c.url} aria-pressed={picked === c.url} onClick={() => pick(c)}>
                    <BookCover title={c.title} url={c.url} />
                    <small>{c.title}{c.year ? ` · ${c.year}` : ""}{c.author ? <><br />{c.author}</> : null}<br />{c.source}</small>
                  </button>
                ))}
              </div>
              <div className="row">
                <button type="button" className="btn sm" disabled={!picked} onClick={() => picked && setCover({ kind: "url", url: picked })}>Sí, es esta portada</button>
              </div>
            </>
          ) : (
            <p className="muted">No encontramos portadas para “{title}”. Revisa el título o sube una foto.</p>
          )}
          <div className="row">
            <label className="btn sm ghost" style={{ flexDirection: "row" }}>
              {uploading ? "Subiendo…" : "Ninguna coincide: subir foto de mi libro"}
              <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
            <button type="button" className="linkbtn" onClick={() => setCover({ kind: "none" })}>Publicar sin portada</button>
          </div>
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 13 }}>Escribe el título y el autor: buscaremos la portada automáticamente.</p>
      )}

      <div className="grid2">
        <label>Género
          <select id="genre" required value={genre} onChange={(e) => setGenre(e.target.value)}>
            <option value="">Elige</option>{GENRES.map((g) => <option key={g}>{g}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="cond-pick">
        <legend>Estado del libro</legend>
        {CONDITIONS.map((c) => (
          <label key={c} className={`cond-opt${condition === c ? " on" : ""}`}>
            <input type="radio" name="condition" value={c} required checked={condition === c} onChange={() => setCondition(c)} />
            <span><b>{c}</b><small>{CONDITION_INFO[c]}</small></span>
          </label>
        ))}
      </fieldset>
      <AddressSelect label="Dirección de recojo" addresses={addresses} value={addressId} onChange={setAddressId} next="/donar" />
      {error && <p className="error">{error}</p>}
      <p className="muted" style={{ fontSize: 13 }}>Por tu seguridad, no incluyas teléfonos, correos ni redes sociales: Sitisbooks coordina todo por ti.</p>
      <button className="btn" disabled={busy || !cover || !!titleErr || !!authorErr}>{busy ? "Publicando…" : "Publicar libro"}</button>
    </form>
  );
}
