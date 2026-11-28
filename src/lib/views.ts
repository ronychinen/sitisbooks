import { createClient } from "@/lib/supabase/client";

/** Suma una visita al libro (una vez por libro y por sesión del navegador). */
export function trackBookView(key: string) {
  try {
    const k = `sb_view_${key}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
  } catch { /* sin sessionStorage: igual se cuenta */ }
  createClient().rpc("track_book_view", { p_key: key }).then(() => {}, () => {});
}
