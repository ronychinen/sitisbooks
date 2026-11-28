/** Interés en un libro, para dar sentido de urgencia. Solo se muestra cuando hay suficientes visitas. */
export default function Interest({ week = 0, total = 0, size = "sm" }: { week?: number; total?: number; size?: "sm" | "md" }) {
  const text = week >= 3 ? `${week} personas lo vieron esta semana`
    : total >= 5 ? `${total} personas lo han visto` : null;
  if (!text) return null;
  return (
    <span className={`interest ${size}`}>
      <svg width={size === "md" ? 15 : 13} height={size === "md" ? 15 : 13} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 2s.5 3-1.5 5.5S8 11 8 14a4 4 0 0 0 8 0c0-1.2-.4-2.2-1-3 2 .5 4 2.6 4 5.5A7 7 0 0 1 5 16.5C5 9 13.5 7 13.5 2Z" /></svg>
      {text}
    </span>
  );
}
