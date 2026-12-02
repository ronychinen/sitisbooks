import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import BookAdminCard, { type AdminBook } from "./BookAdminCard";
import SearchBox from "./SearchBox";
import EnhanceCovers from "./EnhanceCovers";

export const dynamic = "force-dynamic";

const TABS: [string, string][] = [["", "Todos"], ["disponible", "Disponibles"], ["reservado", "Reservados"], ["entregado", "Entregados"], ["retirado", "Retirados"]];

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; st?: string; o?: string; v?: string }> }) {
  const { q = "", st = "", o = "", v = "" } = await searchParams;
  const lista = v === "lista";
  const supabase = await createClient();
  const [{ data, error }, { data: { user } }] = await Promise.all([
    supabase.rpc("admin_list_books", { p_q: q || null, p_status: null }),
    supabase.auth.getUser(),
  ]);
  const all = (data ?? []) as AdminBook[];
  const filtered = st ? all.filter((b) => b.status === st) : all;
  const list = o === "visitas" ? [...filtered].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)) : filtered;
  const href = (s: string, ord = o, vw = v) => { const p = new URLSearchParams(); if (q) p.set("q", q); if (s) p.set("st", s); if (ord) p.set("o", ord); if (vw) p.set("v", vw); const x = p.toString(); return `/admin/libros${x ? `?${x}` : ""}`; };

  return (
    <div className="stack">
      {!q && <EnhanceCovers books={all} adminId={user?.id ?? ""} />}
      <SearchBox initial={q} />
      <div className="subtabs" style={{ margin: 0 }}>
        {TABS.map(([k, label]) => (
          <Link key={k} href={href(k)} aria-current={st === k ? "page" : undefined}>{label}<span className="c">{k ? all.filter((b) => b.status === k).length : all.length}</span></Link>
        ))}
      </div>
      <div className="row" style={{ gap: 6, fontSize: 13 }}>
        <span className="muted">Ordenar:</span>
        <Link className={`opt${o !== "visitas" ? " on" : ""}`} href={href(st, "")}>Más recientes</Link>
        <Link className={`opt${o === "visitas" ? " on" : ""}`} href={href(st, "visitas")}>Más visitados</Link>
        <span className="muted" style={{ marginLeft: "auto" }}>Vista:</span>
        <Link className={`opt${!lista ? " on" : ""}`} href={href(st, o, "")}>▦ Tarjetas</Link>
        <Link className={`opt${lista ? " on" : ""}`} href={href(st, o, "lista")}>☰ Lista</Link>
      </div>
      {error ? <p className="error">No se pudo cargar la lista. ¿Ya corriste el schema.sql?</p>
        : list.length === 0 ? <div className="empty"><p>No hay libros{q ? ` que coincidan con “${q}”` : ""}.</p></div>
        : lista
          ? <div className="blist">
              <div className="brow bh"><span /><span>Título / autor</span><span className="bg">Género</span><span className="bcond">Estado</span><span className="bv">Visitas</span><span className="bd">Donante</span><span className="bf">Publicado</span><span className="bs">Situación</span></div>
              {list.map((b) => <BookAdminCard key={b.id} b={b} adminId={user?.id ?? ""} compact />)}
            </div>
          : <div className="list">{list.map((b) => <BookAdminCard key={b.id} b={b} adminId={user?.id ?? ""} />)}</div>}
    </div>
  );
}
