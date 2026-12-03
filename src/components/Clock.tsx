import { useEffect, useRef } from "react";
import { editor } from "../audio/editor";
import { formatTime } from "../audio/wave";

export function Clock() {
  const el = useRef<HTMLDivElement>(null);
  const sub = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const sr = editor.sr;
      const ph = editor.playhead();
      const a = formatTime((ph ?? editor.cursor) / sr);
      const b = editor.sel ? `Selección ${formatTime((editor.sel.b - editor.sel.a) / sr)}` : `Total ${formatTime(editor.length / sr)}`;
      if (a + b === last) return;
      last = a + b;
      if (el.current) el.current.textContent = a;
      if (sub.current) sub.current.textContent = b;
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="flex min-w-[8.5rem] flex-col items-center rounded-xl bg-background px-3 py-1 leading-tight">
      <div ref={el} className="text-xl font-semibold tabular-nums tracking-tight" />
      <div ref={sub} className="text-[10px] text-muted-foreground tabular-nums" />
    </div>
  );
}
