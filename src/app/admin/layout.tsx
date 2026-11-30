import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/supabase/server";
import AdminNav from "./AdminNav";

export const metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile } = await requireProfile("/admin");
  if (!profile.is_admin) notFound();
  const [u, r, b] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("requests").select("id", { count: "exact", head: true }).eq("status", "pago_en_revision"),
    supabase.from("catalog").select("id", { count: "exact", head: true }),
  ]);
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}><h2>Panel de coordinación</h2></div>
      <div className="adminlay">
        <AdminNav counts={{ review: r.count ?? 0, users: u.count ?? 0, books: b.count ?? 0 }} />
        <div className="adminmain">{children}</div>
      </div>
    </>
  );
}
