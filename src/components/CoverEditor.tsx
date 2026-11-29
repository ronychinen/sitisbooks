"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";

/** Editor de portada: recortar (arrastrar y zoom) y girar en pasos de 90°. Devuelve la imagen editada en WebP/JPEG. */
export default function CoverEditor({ src, onDone, onClose }: { src: string; onDone: (b: Blob) => void; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [aspect, setAspect] = useState(2 / 3);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { dlg.current?.showModal(); }, []);
  const onComplete = useCallback((_: Area, px: Area) => setArea(px), []);

  async function save() {
    if (!area) return;
    setBusy(true); setErr("");
    try { onDone(await cropImage(src, area, rotation)); }
    catch { setErr("No se puede editar esta imagen porque viene de otro sitio. Descárgala y súbela como foto para recortarla."); }
    finally { setBusy(false); }
  }

  return (
    <dialog ref={dlg} className="review-modal cover-editor" onClose={onClose} aria-label="Editar portada">
      <div className="rm-body" style={{ gap: 12 }}>
        <button type="button" className="rm-close" onClick={() => dlg.current?.close()} aria-label="Cerrar">×</button>
        <h3 style={{ margin: 0 }}>Editar portada</h3>
        <div className="ce-stage">
          <Cropper image={src} crop={crop} zoom={zoom} rotation={rotation} aspect={aspect} minZoom={1} maxZoom={4}
            onCropChange={setCrop} onZoomChange={setZoom} onRotationChange={setRotation} onCropComplete={onComplete}
            objectFit="contain" showGrid />
        </div>
        <span className="muted" style={{ fontSize: 12.5 }}>Arrastra para mover y usa el zoom (o pellizca en el celular) para ajustar el recorte.</span>
        <label className="ce-zoom">Zoom
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
        </label>
        <div className="row between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn sm ghost" onClick={() => setRotation((r) => (r + 270) % 360)} aria-label="Girar a la izquierda">↺ Girar</button>
            <button type="button" className="btn sm ghost" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Girar a la derecha">Girar ↻</button>
          </div>
          <div className="row" style={{ gap: 6 }} role="radiogroup" aria-label="Formato">
            {([["Libro", 2 / 3], ["3:4", 3 / 4], ["Cuadrado", 1]] as const).map(([l, a]) => (
              <button type="button" key={l} role="radio" aria-checked={aspect === a} className={`opt${aspect === a ? " on" : ""}`} onClick={() => setAspect(a)}>{l}</button>
            ))}
          </div>
        </div>
        {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
        <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn ghost" onClick={() => dlg.current?.close()} disabled={busy}>Cancelar</button>
          <button type="button" className="btn" onClick={save} disabled={busy || !area}>{busy ? "Guardando…" : "Usar esta portada"}</button>
        </div>
      </div>
    </dialog>
  );
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img); img.onerror = fail; img.src = src;
  });
}

async function cropImage(src: string, px: Area, rotation: number): Promise<Blob> {
  const img = await loadImage(src);
  const rad = (rotation * Math.PI) / 180;
  const bw = Math.abs(Math.cos(rad) * img.naturalWidth) + Math.abs(Math.sin(rad) * img.naturalHeight);
  const bh = Math.abs(Math.sin(rad) * img.naturalWidth) + Math.abs(Math.cos(rad) * img.naturalHeight);
  const full = document.createElement("canvas");
  full.width = Math.round(bw); full.height = Math.round(bh);
  const fc = full.getContext("2d")!;
  fc.translate(bw / 2, bh / 2); fc.rotate(rad); fc.translate(-img.naturalWidth / 2, -img.naturalHeight / 2);
  fc.drawImage(img, 0, 0);
  // Recorte final, limitado a 1200 px por lado
  const scale = Math.min(1, 1200 / Math.max(px.width, px.height));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(px.width * scale)); out.height = Math.max(1, Math.round(px.height * scale));
  const oc = out.getContext("2d")!;
  oc.imageSmoothingQuality = "high";
  oc.fillStyle = "#fff"; oc.fillRect(0, 0, out.width, out.height);
  oc.drawImage(full, px.x, px.y, px.width, px.height, 0, 0, out.width, out.height);
  const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/webp", 0.85));
  if (blob && blob.type === "image/webp") return blob;
  return (await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/jpeg", 0.85)))!;
}
