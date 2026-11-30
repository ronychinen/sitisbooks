"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Counts = { review: number; users: number; books: number };

export default function AdminNav({ counts }: { counts: Counts }) {
  const p = usePathname();
  const items: [string, string, number?, boolean?][] = [
    ["/admin", "Intercambios", counts.review, counts.review > 0],
    ["/admin/usuarios", "Usuarios", counts.users],
    ["/admin/libros", "Libros", counts.books],
    ["/admin/ingresos", "Ingresos"],
    ["/admin/creditos", "Compras de créditos"],
    ["/admin/actividad", "Actividad"],
    ["/admin/nps", "NPS"],
    ["/admin/ajustes", "Tarifas y pagos"],
  ];
  return (
    <nav className="adminnav" aria-label="Admin">
      {items.map(([href, label, n, alert]) => (
        <Link key={href} href={href} aria-current={p === href ? "page" : undefined}>
          <span>{label}</span>
          {n != null && <span className={alert ? "c alert" : "c"} title={href === "/admin" ? "Pagos en revisión" : undefined}>{n}</span>}
        </Link>
      ))}
    </nav>
  );
}
