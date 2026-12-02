// Modelos de visión de Gemini (nivel gratuito). Se consultan los disponibles para la clave y se prueban en orden.
const FIXED = (process.env.GEMINI_MODEL || "").split(",").map((m) => m.trim()).filter(Boolean);
let cache: { at: number; list: string[] } | null = null;

export async function geminiModels(key: string): Promise<string[]> {
  if (FIXED.length) return FIXED;
  if (cache && Date.now() - cache.at < 6 * 3600_000) return cache.list;
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const j = await r.json();
      const ver = (n: string) => parseFloat(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? "0");
      const list: string[] = (j.models ?? [])
        .filter((m: { name: string; supportedGenerationMethods?: string[] }) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m: { name: string }) => m.name.replace(/^models\//, ""))
        .filter((n: string) => /^gemini-[\d.]+-flash/.test(n) && !/(image|tts|audio|live|thinking|exp)/.test(n))
        // Primero estables (sin preview), luego la versión más nueva; "lite" antes (más cupo gratis)
        .sort((a: string, b: string) => (+/preview/.test(a) - +/preview/.test(b)) || (ver(b) - ver(a)) || (+!/lite/.test(a) - +!/lite/.test(b)));
      if (list.length) { cache = { at: Date.now(), list: list.slice(0, 4) }; return cache.list; }
    } else console.error("identify list", r.status, (await r.text()).slice(0, 300));
  } catch (e) { console.error("identify list", e); }
  return ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
}


/** Llamada de texto a Gemini con respuesta JSON. Devuelve null si no hay clave o falla. */
export async function geminiJSON<T>(prompt: string, schema: object): Promise<T | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  for (const model of await geminiModels(key)) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, responseMimeType: "application/json", responseSchema: schema } }),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) { console.error("gemini", model, r.status, (await r.text()).slice(0, 200)); continue; }
      const j = await r.json();
      return JSON.parse(j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "") as T;
    } catch (e) { console.error("gemini", model, e); }
  }
  return null;
}
