/** Pide a la IA que identifique el libro a partir de la foto de la portada. Nunca lanza error. */
export async function identifyCover(img: Blob): Promise<{ title: string; author: string; genre: string } | null> {
  try {
    const fd = new FormData();
    fd.append("image", img, "portada");
    const r = await fetch("/api/identify", { method: "POST", body: fd });
    if (!r.ok) return null;
    const j = await r.json();
    return j.found ? { title: j.title, author: j.author ?? "", genre: j.genre ?? "" } : null;
  } catch { return null; }
}
