"use client";
import { useRef, useState } from "react";
import { optimizeImage } from "@/lib/image";

export type ScanPick = { title: string; author: string; cover: string | null; photo: Blob | null };
type Hit = { title: string; author: string; url: string | null; year?: string };

/** Foto de la portada → lectura del texto (OCR en el navegador) → libros que coinciden. */
export default function CoverScan({ onPick }: { onPick: (p: ScanPick) => void }) {
  const input = useRef<HTMLInputElement>(null);     // cámara (se reinicia para poder elegir la misma foto otra vez)
  const gallery = useRef<HTMLInputElement>(null);   // galería de fotos
  const [state, setState] = useState<"idle" | "reading" | "searching" | "error">("idle");
  const [done, setDone] = useState("");
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState("");
  const [guess, setGuess] = useState("");
  const [msg, setMsg] = useState("");

  async function scan(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setState("error"); setMsg("Elige una foto de la portada."); return; }
    setState("reading"); setProgress(0); setMsg(""); setDone("");
    try {
      const img = await optimizeImage(file, { maxSide: 1600, quality: 0.9 });
      const small = await optimizeImage(file, { maxSide: 1200, quality: 0.82 });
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
      const top: Hit | undefined = (r.hits ?? [])[0];
      // Se completa solo con la mejor coincidencia; la portada es la foto del usuario
      const best = top ? { title: top.title, author: top.author } : { title: [...lines].sort((a, b) => b.h - a.h)[0].t, author: "" };
      onPick({ ...best, cover: null, photo: small });
      setDone(top ? `Listo: “${best.title}”${best.author ? ` de ${best.author}` : ""}. Revisa los datos y elige género y estado.` : "No identificamos el libro: completamos el título con lo que leímos. Revísalo y agrega el autor.");
      setState("idle");
    } catch {
      setState("error"); setMsg("No pudimos analizar la foto. Revisa tu conexión e inténtalo otra vez, o escribe el título.");
    }
  }



  return (
    <div className="scan panel stack" style={{ gap: 12 }}>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { scan(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => { scan(e.target.files?.[0]); e.target.value = ""; }} />
      {state === "idle" || state === "error" ? (
        <div className="row between" style={{ gap: 12 }}>
          <div className="stack" style={{ gap: 2, flex: "1 1 220px" }}>
            <b>{done ? "📷 ¿Otro libro? Escanea su portada" : "📷 Escanea la portada"}</b>
            <span className="muted" style={{ fontSize: 13 }}>Toma una foto de la portada o súbela desde tu galería, y completamos el título, el autor y la portada por ti.</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => input.current?.click()}>Tomar foto</button>
            <button type="button" className="btn ghost" onClick={() => gallery.current?.click()}>Subir de la galería</button>
          </div>
          {msg && <p className="error" style={{ margin: 0, flexBasis: "100%" }}>{msg}</p>}
          {done && <p className="note" style={{ margin: 0, flexBasis: "100%" }}>✓ {done}</p>}
        </div>
      ) : (
        <div className="row" style={{ gap: 14, alignItems: "flex-start", flexWrap: "nowrap" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt="Tu foto" className="scan-photo" />}
          <div className="stack" style={{ gap: 10, minWidth: 0, flex: 1 }}>
            {state === "reading" && <><b>Leyendo la portada… {progress ? `${progress}%` : ""}</b><span className="muted" style={{ fontSize: 13 }}>La primera vez puede tardar unos segundos.</span><div className="scan-bar"><i style={{ width: `${Math.max(5, progress)}%` }} /></div></>}
            {state === "searching" && <><b>Buscando el libro…</b><span className="muted" style={{ fontSize: 13 }}>Leímos: “{guess}”</span></>}
          </div>
        </div>
      )}
    </div>
  );
}
