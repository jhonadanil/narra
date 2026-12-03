import { useEffect, useRef, useState } from "react";
import { editor } from "../audio/editor";
import { gainToDb } from "../audio/wave";

const pct = (db: number) => Math.max(0, Math.min(100, ((db + 60) / 60) * 100));

/** Medidor de entrada. Zona buena para voz: de −18 a −6 dBFS. */
export function Meter() {
  const bar = useRef<HTMLDivElement>(null);
  const peak = useRef<HTMLDivElement>(null);
  const read = useRef<HTMLSpanElement>(null);
  const [clip, setClip] = useState(false);
  const clipRef = useRef(false);

  useEffect(() => {
    let raf = 0;
    let hold = -120;
    let holdAt = 0;
    let shown = -120;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const db = editor.micOn ? Math.min(0, gainToDb(editor.rec.level())) : -120;
      shown = db > shown ? db : shown - 0.9; // caída suave
      if (db > hold || t - holdAt > 1500) {
        hold = db;
        holdAt = t;
      }
      if (db >= -0.1 && !clipRef.current) {
        clipRef.current = true;
        setClip(true);
      }
      if (bar.current) {
        bar.current.style.width = `${pct(shown)}%`;
        bar.current.style.background = shown > -1 ? "var(--rec)" : shown > -6 ? "var(--warn)" : "var(--ok)";
      }
      if (peak.current) peak.current.style.left = `${pct(hold)}%`;
      if (read.current) read.current.textContent = hold > -100 ? `${hold.toFixed(0)} dB` : "—";
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="flex items-center gap-2">
      <div className="relative h-3 w-56 overflow-hidden rounded-full bg-muted">
        <div className="absolute inset-y-0 bg-ok/20" style={{ left: `${pct(-18)}%`, width: `${pct(-6) - pct(-18)}%` }} />
        <div ref={bar} className="absolute inset-y-0 left-0 rounded-full" style={{ width: 0 }} />
        <div ref={peak} className="absolute inset-y-0 w-0.5 bg-foreground/70" />
      </div>
      <span ref={read} className="w-12 text-right text-xs text-muted-foreground tabular-nums" />
      <button
        onClick={() => {
          clipRef.current = false;
          setClip(false);
        }}
        title="Se pone rojo si la señal llega a 0 dB (saturación). Clic para limpiar."
        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide transition-colors ${
          clip ? "bg-rec text-background" : "bg-muted text-muted-foreground"
        }`}
      >
        CLIP
      </button>
    </div>
  );
}
