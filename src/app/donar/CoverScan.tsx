"use client";
import { useRef, useState } from "react";
import { optimizeImage } from "@/lib/image";

export type ScanPick = { title: string; author: string; cover: string | null; photo: Blob | null };
type Hit = { title: string; author: string; url: string | null; year?: string };

/** Foto de la portada → lectura del texto (OCR en el navegador) → libros que coinciden. */
export default function CoverScan({ onPick }: { onPick: (p: ScanPick) => void }) {
  const input = useRef<HTMLInputElement>(null);     // cámara
  const gallery = useRef<HTMLInputElement>(null);   // galería de fotos
  const [state, setState] = useState<"idle" | "reading" | "searching" | "results" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [hits, setHits] = useState<Hit[]>([]);
  const [guess, setGuess] = useState("");
  const [msg, setMsg] = useState("");

  async function scan(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setState("error"); setMsg("Elige una foto de la portada."); return; }
    setState("reading"); setProgress(0); setHits([]); setMsg("");
    try {
      const img = await optimizeImage(file, { maxSide: 1600, quality: 0.9 });
      const small = await optimizeImage(file, { maxSide: 1200, quality: 0.82 });
      setPhoto(small);
      setPreview(URL.createObjectURL(small));
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(["spa", "eng"], 1, {
        logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") setProgress(Math.round(m.progress * 100)); },
      });
      const { data } = await worker.recognize(img, {}, { blocks: true, text: true });
      await worker.terminate();
      // Líneas legibles, de la letra más grande a la más chica (el título suele ser lo más grande)
      const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
        .map((l) => ({ t: l.text.replace(/[^\p{L}\p{N}'’.,:¿?¡! -]/gu, " ").replace(/\s+/g, " ").trim(), h: l.bbox.y1 - l.bbox.y0, c: l.confidence }))
        .filter((l) => l.c > 45 && /\p{L}{3,}/u.test(l.t));
      if (!lines.length) { setState("error"); setMsg("No pudimos leer texto en la foto. Prueba con más luz, de frente y sin reflejos, o escribe el título."); return; }
      const big = [...lines].sort((a, b) => b.h - a.h).slice(0, 3).map((l) => l.t).join(" ");
      const text = lines.map((l) => l.t).join(" ");
      setGuess([...lines].sort((a, b) => b.h - a.h)[0].t);
      setState("searching");
      const r = await fetch(`/api/identify?big=${encodeURIComponent(big)}&text=${encodeURIComponent(text)}`).then((x) => x.json());
      setHits(r.hits ?? []);
      setState("results");
    } catch {
      setState("error"); setMsg("No pudimos analizar la foto. Revisa tu conexión e inténtalo otra vez, o escribe el título.");
    }
  }

  const pick = (h: Hit, usePhoto = false) => { onPick({ title: h.title, author: h.author, cover: usePhoto ? null : h.url, photo: usePhoto || !h.url ? photo : null }); reset(); };
  function reset() { setState("idle"); setHits([]); setMsg(""); if (input.current) input.current.value = ""; if (gallery.current) gallery.current.value = ""; }

  return (
    <div className="scan panel stack" style={{ gap: 12 }}>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => scan(e.target.files?.[0])} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => scan(e.target.files?.[0])} />
      {state === "idle" || state === "error" ? (
        <div className="row between" style={{ gap: 12 }}>
          <div className="stack" style={{ gap: 2, flex: "1 1 220px" }}>
            <b>📷 Escanea la portada</b>
            <span className="muted" style={{ fontSize: 13 }}>Toma una foto de la portada o súbela desde tu galería, y completamos el título, el autor y la portada por ti.</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => input.current?.click()}>Tomar foto</button>
            <button type="button" className="btn ghost" onClick={() => gallery.current?.click()}>Subir de la galería</button>
          </div>
          {msg && <p className="error" style={{ margin: 0, flexBasis: "100%" }}>{msg}</p>}
        </div>
      ) : (
        <div className="row" style={{ gap: 14, alignItems: "flex-start", flexWrap: "nowrap" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt="Tu foto" className="scan-photo" />}
          <div className="stack" style={{ gap: 10, minWidth: 0, flex: 1 }}>
            {state === "reading" && <><b>Leyendo la portada… {progress ? `${progress}%` : ""}</b><span className="muted" style={{ fontSize: 13 }}>La primera vez puede tardar unos segundos.</span><div className="scan-bar"><i style={{ width: `${Math.max(5, progress)}%` }} /></div></>}
            {state === "searching" && <><b>Buscando el libro…</b><span className="muted" style={{ fontSize: 13 }}>Leímos: “{guess}”</span></>}
            {state === "results" && (hits.length ? (
              <>
                <b>¿Es alguno de estos?</b>
                <div className="scan-hits">
                  {hits.map((h, i) => (
                    <button type="button" key={i} className="scan-hit" onClick={() => pick(h)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {h.url ? <img src={h.url} alt="" /> : <span className="scan-nocover">Sin portada</span>}
                      <span><b>{h.title}</b><small>{h.author}{h.year ? ` · ${h.year}` : ""}</small></span>
                    </button>
                  ))}
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <button type="button" className="linkbtn" onClick={() => pick(hits[0], true)}>Es el primero, pero usar mi foto como portada</button>
                  <button type="button" className="linkbtn" onClick={() => { onPick({ title: guess, author: "", cover: null, photo }); reset(); }}>Ninguno: uso mi foto y escribo los datos</button>
                </div>
              </>
            ) : (
              <>
                <b>No encontramos el libro</b>
                <span className="muted" style={{ fontSize: 13 }}>Leímos: “{guess}”. Puedes usar ese texto como título y corregirlo.</span>
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn sm" onClick={() => { onPick({ title: guess, author: "", cover: null, photo }); reset(); }}>Usar el texto y mi foto</button>
                  <button type="button" className="btn sm ghost" onClick={() => { reset(); input.current?.click(); }}>Tomar otra foto</button>
                  <button type="button" className="btn sm ghost" onClick={() => { reset(); gallery.current?.click(); }}>Elegir de la galería</button>
                </div>
              </>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
