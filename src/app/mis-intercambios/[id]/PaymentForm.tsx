"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { extFor, optimizeImage } from "@/lib/image";
import { soles } from "@/lib/constants";
import FileDrop from "@/components/FileDrop";

export default function PaymentForm({ requestId, total }: { requestId: string; total: number }) {
  const supabase = createClient();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cancelAsk, setCancelAsk] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { setError("Adjunta la captura o foto de tu comprobante."); return; }
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") { setError("El comprobante debe ser una imagen o PDF."); return; }
    if (file.size > (file.type === "application/pdf" ? 8 : 20) * 1024 * 1024) { setError(file.type === "application/pdf" ? "El PDF pesa más de 8 MB." : "La imagen pesa más de 20 MB."); return; }
    setBusy(true); setError("");
    const { data: { user } } = await supabase.auth.getUser();
    // Las fotos se reducen (legibles, sin metadatos); los PDF se suben tal cual
    const body = file.type === "application/pdf" ? file : await optimizeImage(file, { maxSide: 1800, quality: 0.85 });
    const ext = extFor(body);
    const path = `${user!.id}/${requestId}-${Date.now()}.${ext}`;
    const up = await supabase.storage.from("comprobantes").upload(path, body, { contentType: body.type || file.type });
    if (up.error) { setBusy(false); setError("No pudimos subir el comprobante. Inténtalo de nuevo."); return; }
    // Enlace temporal (7 días) para adjuntar el comprobante en el aviso al admin
    const signed = await supabase.storage.from("comprobantes").createSignedUrl(path, 7 * 24 * 3600);
    const base = { p_request: requestId, p_method: null, p_operation: null, p_proof: path };
    let { error } = await supabase.rpc("submit_payment", { ...base, p_proof_url: signed.data?.signedUrl ?? null });
    if (error?.code === "PGRST202") ({ error } = await supabase.rpc("submit_payment", base)); // base de datos aún sin actualizar
    setBusy(false);
    if (error) { setError(error.message); return; }
    router.refresh();
  }

  return (
    <form className="stack" onSubmit={submit}>
      <FileDrop file={file} onChange={(f) => { setFile(f); setError(""); }} />
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Enviando…" : `Enviar comprobante de ${soles(total)}`}</button>
      {cancelAsk ? (
        <div className="row"><span className="muted">¿Cancelar el pedido? Recuperas tu crédito.</span>
          <button type="button" className="btn sm danger" onClick={async () => { await supabase.rpc("cancel_my_request", { p_request: requestId }); router.refresh(); }}>Sí, cancelar</button>
          <button type="button" className="btn sm ghost" onClick={() => setCancelAsk(false)}>No</button></div>
      ) : <button type="button" className="linkbtn" style={{ alignSelf: "flex-start" }} onClick={() => setCancelAsk(true)}>Cancelar pedido</button>}
    </form>
  );
}
