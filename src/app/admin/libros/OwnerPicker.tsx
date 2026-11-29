"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type Owner = { id: string; name: string; email: string | null };
type P = { id: string; first_name: string; last_name: string; email: string | null; banned_at: string | null };

/** Buscador de usuarios por nombre o correo (solo admin). */
export default function OwnerPicker({ value, onChange }: { value: Owner; onChange: (o: Owner) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<P[]>([]);
  const [idx, setIdx] = useState(0);
  const req = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setItems([]); return; }
    const n = ++req.current;
    const t = setTimeout(async () => {
      const first = term.split(/\s+/)[0].replace(/[%,()*\\]/g, "");
      const { data } = await createClient().from("profiles").select("id, first_name, last_name, email, banned_at")
        .or(`first_name.ilike.%${first}%,last_name.ilike.%${first}%,email.ilike.%${first}%`).limit(30);
      if (n !== req.current) return;
      const words = term.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/);
      const norm = (p: P) => `${p.first_name} ${p.last_name} ${p.email ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      setItems(((data ?? []) as P[]).filter((p) => !p.banned_at && words.every((w) => norm(p).includes(w))).slice(0, 8));
      setIdx(0); setOpen(true);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const choose = (p: P) => { onChange({ id: p.id, name: `${p.first_name} ${p.last_name}`.trim(), email: p.email }); setQ(""); setItems([]); setOpen(false); };

  return (
    <label className="ac">Donante
      <input value={q} placeholder={`${value.name}${value.email ? ` · ${value.email}` : ""}`} autoComplete="off"
        role="combobox" aria-expanded={open && items.length > 0} aria-controls="owner-list"
        onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!open || !items.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => (i + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => (i - 1 + items.length) % items.length); }
          else if (e.key === "Enter") { e.preventDefault(); choose(items[idx]); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>Actual: <b>{value.name || "—"}</b>{value.email ? ` · ${value.email}` : ""}. Escribe un nombre o correo para cambiarlo.</span>
      {open && q.trim().length >= 2 && (
        <ul className="ac-list" id="owner-list" role="listbox">
          {items.length ? items.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === idx} onMouseDown={(e) => { e.preventDefault(); choose(p); }} onMouseEnter={() => setIdx(i)}>
              <span><b>{p.first_name} {p.last_name}</b><small>{p.email}</small></span>
            </li>
          )) : <li aria-disabled="true"><span><small>Sin coincidencias</small></span></li>}
        </ul>
      )}
    </label>
  );
}
