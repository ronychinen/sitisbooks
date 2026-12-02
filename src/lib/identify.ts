export type CoverAI = { found: boolean; title: string; author: string; genre: string; summary: string; box: [number, number, number, number] | null; rotation: number };

/** Pide a la IA que identifique el libro y ubique la portada en la foto. Nunca lanza error. */
export async function identifyCover(img: Blob): Promise<CoverAI | null> {
  try {
    const fd = new FormData();
    fd.append("image", img, "portada");
    const r = await fetch("/api/identify", { method: "POST", body: fd });
    if (!r.ok) return null;
    const j = await r.json();
    return { found: !!j.found, title: j.title ?? "", author: j.author ?? "", genre: j.genre ?? "", summary: j.summary ?? "", box: j.box ?? null, rotation: j.rotation ?? 0 };
  } catch { return null; }
}
