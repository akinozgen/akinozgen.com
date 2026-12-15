import { useRef, useState, type PointerEvent } from "react";

/** Only the next locked card can be lifted. Release below the threshold to put it back. */
export function Lift({ index, submit }: { index: number; submit: () => void }) {
  const [distance, setDistance] = useState<number | null>(null);
  const origin = useRef<{ id: number; y: number; threshold: number } | null>(null);
  const [hint, setHint] = useState(false);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { id: e.pointerId, y: e.clientY, threshold: e.currentTarget.clientHeight * 0.62 };
    setDistance(0);
    setHint(true);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const start = origin.current;
    if (!start || start.id !== e.pointerId) return;
    const n = Math.max(0, Math.min(1, (start.y - e.clientY) / start.threshold));
    setDistance(n);
    const card = e.currentTarget.parentElement!;
    card.style.setProperty("--lift", String(n));
  };
  const reset = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== origin.current?.id) return;
    const { y, threshold } = origin.current;
    origin.current = null;
    e.currentTarget.parentElement!.style.removeProperty("--lift");
    setDistance(null);
    if (e.type === "pointerup" && y - e.clientY >= threshold) submit();
  };
  return (
    <button
      className="lift"
      data-dragging={distance !== null || undefined}
      tabIndex={-1}
      aria-label={`${index + 1}. ipucu için yukarı kaydır, bir hak kullanır`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={reset}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
      onClick={() => setHint(true)}
      onAnimationEnd={() => setHint(false)}
    >
      {hint && (
        <span key={distance === null ? "out" : "in"} className={distance === null ? "tip" : ""}>
          {distance === 1 ? "Açmak için bırak" : "↑ Yukarı kaydır"} · 1 hak
        </span>
      )}
    </button>
  );
}
