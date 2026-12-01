"use client";
import { useRef, useState } from "react";
import { optimizeImage } from "@/lib/image";

/** Foto de la portada (cámara o galería). Se usa como portada y la IA intenta identificar título y autor. */
export default function CoverScan({ onPhoto, busy = false }: { onPhoto: (b: Blob) => void; busy?: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const [working, setWorking] = useState(false);

  async function pick(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setMsg("Elige una foto de la portada."); return; }
    if (file.size > 20 * 1024 * 1024) { setMsg("La foto pesa más de 20 MB."); return; }
    setMsg(""); setWorking(true);
    try { onPhoto(await optimizeImage(file, { maxSide: 1600, quality: 0.9 })); }
    finally { setWorking(false); }
  }

  return (
    <div className="scan panel row between" style={{ gap: 12 }}>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="stack" style={{ gap: 2, flex: "1 1 220px" }}>
        <b>📷 Foto de la portada</b>
        <span className="muted" style={{ fontSize: 13 }}>Toma una foto de tu libro o súbela desde tu galería. Con IA completamos el título y el autor por ti.</span>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn" disabled={busy || working} onClick={() => camera.current?.click()}>{busy || working ? "Subiendo…" : "Tomar foto"}</button>
        <button type="button" className="btn ghost" disabled={busy || working} onClick={() => gallery.current?.click()}>Subir de la galería</button>
      </div>
      {msg && <p className="error" style={{ margin: 0, flexBasis: "100%" }}>{msg}</p>}
    </div>
  );
}
