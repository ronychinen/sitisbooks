"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Conexión con el Instagram de Sitisbooks: ID de la cuenta y token (se guarda cifrado). */
export default function InstagramSettings({ userId, updatedAt }: { userId: string | null; updatedAt: string | null }) {
  const [id, setId] = useState(userId ?? "");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; t: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const check = useCallback(async () => {
    setStatus({ ok: false, t: "Comprobando conexión…" });
    const j = await fetch("/api/admin/instagram", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "No se pudo comprobar." }));
    setStatus(j.ok ? { ok: true, t: `Conectado como @${j.username}` } : { ok: false, t: j.error || "Sin conectar" });
  }, []);
  useEffect(() => { if (userId && updatedAt) check(); else setStatus({ ok: false, t: "Sin conectar" }); }, [userId, updatedAt, check]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = await createClient().rpc("admin_set_instagram", { p_user_id: id.trim() || null, p_token: token.trim() || null });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: error.message });
    setToken("");
    setMsg({ ok: true, t: "Guardado." });
    check();
  }

  return (
    <form className="panel stack" onSubmit={save} style={{ gap: 12 }}>
      <div className="row between">
        <b>Instagram</b>
        {status && <span className={`chip ${status.ok ? "s-entregado" : "s-cancelado"}`}>{status.t}</span>}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Para publicar libros desde Admin → Libros. El token se guarda cifrado y solo se usa en el servidor; se renueva solo cada 20 días.</p>
      <div className="grid2">
        <label>ID de la cuenta de Instagram
          <input inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ""))} placeholder="Ej.: 17841400000000000" />
        </label>
        <label>Token de acceso
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={updatedAt ? "•••••• guardado (pega uno nuevo para reemplazarlo)" : "Pega aquí el token de Meta"} />
        </label>
      </div>
      {updatedAt && <span className="muted" style={{ fontSize: 12 }}>Token actualizado el {new Date(updatedAt).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" })}.</span>}
      {msg && <p className={msg.ok ? "note" : "error"} style={{ margin: 0 }}>{msg.t}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn sm" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
        <button type="button" className="btn sm ghost" onClick={check} disabled={busy}>Probar conexión</button>
      </div>
    </form>
  );
}
