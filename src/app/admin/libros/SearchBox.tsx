"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function SearchBox({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const router = useRouter();
  const sp = useSearchParams();
  function go(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams(sp.toString());
    if (q.trim()) p.set("q", q.trim()); else p.delete("q");
    router.replace(`/admin/libros${p.toString() ? `?${p}` : ""}`, { scroll: false });
  }
  return (
    <form className="row" onSubmit={go} style={{ gap: 8, flexWrap: "nowrap" }}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por título, autor o correo del donante" style={{ flex: 1, minWidth: 0 }} />
      <button className="btn">Buscar</button>
    </form>
  );
}
