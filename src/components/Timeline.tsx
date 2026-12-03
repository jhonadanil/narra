import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { X } from "lucide-react";
import { editor, useEditor } from "../audio/editor";
import { BLOCK } from "../audio/wave";

export type WaveHandle = {
  zoom: (factor: number) => void;
  fit: () => void;
  zoomToSel: () => void;
};

const HEAD = 184; // ancho de la cabecera de cada pista
const RULER = 26;
const COLORS = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"];

function niceStep(seconds: number) {
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
  return steps.find((s) => s >= seconds) ?? 3600;
}

function rulerLabel(sec: number, step: number) {
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  return `${m}:${r.toFixed(dec).padStart(dec ? dec + 3 : 2, "0")}`;
}

export const Timeline = forwardRef<WaveHandle, { vzoom: number }>(function Timeline({ vzoom }, ref) {
  const e = useEditor();
  const root = useRef<HTMLDivElement>(null);
  const rulerBox = useRef<HTMLDivElement>(null);
  const rulerCv = useRef<HTMLCanvasElement>(null);
  const cvs = useRef(new Map<number, HTMLCanvasElement>());
  const boxes = useRef(new Map<number, HTMLDivElement>());
  const view = useRef({ start: 0, spp: 256 }); // spp = muestras por píxel
  const lastKey = useRef("");
  const vz = useRef(vzoom);
  vz.current = vzoom;
  type Drag =
    | { mode: "new"; x0: number; y0: number; s0: number; moved: boolean }
    | { mode: "resize"; x0: number; y0: number; fixed: number; moved: boolean }
    | { mode: "move"; x0: number; y0: number; moved: boolean };
  const drag = useRef<Drag | null>(null);
  const fitted = useRef(-1);

  const width = () => rulerBox.current?.clientWidth ?? 800;
  const clampView = () => {
    const v = view.current;
    const total = editor.length;
    v.spp = Math.max(1, Math.min(v.spp, Math.max(1, total / 100)));
    v.start = Math.max(0, Math.min(v.start, Math.max(0, total - width() * v.spp * 0.1)));
  };
  const fit = () => {
    const len = Math.max(editor.length, editor.sr * 5);
    view.current = { start: 0, spp: Math.max(1, len / Math.max(200, width() - 8)) };
  };
  const zoomAt = (factor: number, anchorPx = width() / 2) => {
    const v = view.current;
    const anchor = v.start + anchorPx * v.spp;
    v.spp = Math.max(1, v.spp / factor);
    v.start = anchor - anchorPx * v.spp;
    clampView();
  };

  useImperativeHandle(ref, () => ({
    zoom: (f) => zoomAt(f),
    fit,
    zoomToSel: () => {
      const s = editor.sel;
      if (!s) return;
      const v = view.current;
      v.spp = Math.max(1, (s.b - s.a) / Math.max(100, width() - 40));
      v.start = s.a - 20 * v.spp;
      clampView();
    },
  }));

  useEffect(() => {
    const scroller = root.current!;
    let raf = 0;

    const prep = (cv: HTMLCanvasElement, W: number, H: number) => {
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
        cv.style.width = W + "px";
        cv.style.height = H + "px";
      }
      const g = cv.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      return g;
    };

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const W = width();
      if (!W) return;
      const tracks = editor.tracks;
      const ph = editor.playhead();
      const v = view.current;
      if (ph != null && (ph > v.start + W * v.spp * 0.92 || ph < v.start)) v.start = Math.max(0, ph - W * v.spp * 0.08);
      if (fitted.current !== editor.fitToken) {
        fitted.current = editor.fitToken;
        if (editor.length) fit();
      }
      const sizes = tracks.map((t) => boxes.current.get(t.id)?.clientHeight ?? 0);
      const key = [
        tracks.map((t) => `${t.id}:${editor.waveOf(t.id).id}:${editor.waveOf(t.id).length}:${t.mute ? 1 : 0}${t.solo ? 1 : 0}`).join(),
        editor.active, sizes.join(), editor.ghost?.delta, editor.ghost?.target, v.start, v.spp, W, editor.sel?.a, editor.sel?.b, editor.cursor, ph,
        vz.current, document.documentElement.className, editor.status, editor.sr,
      ].join("|");
      if (key === lastKey.current) return;
      lastKey.current = key;

      const css = getComputedStyle(document.documentElement);
      const c = (n: string) => css.getPropertyValue(n).trim();
      const spp = v.spp;
      const sr = editor.sr;
      const stepSmp = niceStep((spp * 90) / sr) * sr;
      const stepSec = stepSmp / sr;
      const first = Math.floor(v.start / stepSmp) * stepSmp;
      const recording = editor.status === "rec";

      // Regla
      if (rulerCv.current) {
        const g = prep(rulerCv.current, W, RULER);
        g.font = "11px 'Geist Variable', sans-serif";
        g.textBaseline = "middle";
        g.fillStyle = c("--muted-foreground");
        g.strokeStyle = c("--border");
        for (let t = first; t < v.start + W * spp; t += stepSmp) {
          const x = Math.round((t - v.start) / spp) + 0.5;
          if (x < 0) continue;
          g.beginPath();
          g.moveTo(x, RULER - 7);
          g.lineTo(x, RULER);
          g.stroke();
          g.fillText(rulerLabel(t / sr, stepSec), x + 5, RULER / 2);
        }
        if (editor.sel) {
          g.fillStyle = c("--selection");
          g.fillRect((editor.sel.a - v.start) / spp, 0, (editor.sel.b - editor.sel.a) / spp, RULER);
        }
      }

      // Carriles
      tracks.forEach((t, idx) => {
        const cv = cvs.current.get(t.id);
        const box = boxes.current.get(t.id);
        if (!cv || !box) return;
        const H = box.clientHeight;
        const g = prep(cv, W, H);
        const w = editor.waveOf(t.id);
        const isActive = t.id === editor.active;
        const mid = H / 2;
        const amp = (H / 2 - 6) * vz.current;
        const audible = !t.mute && (!tracks.some((x) => x.solo) || t.solo);

        // Rejilla
        g.strokeStyle = c("--grid-line");
        g.globalAlpha = 0.45;
        for (let x0 = first; x0 < v.start + W * spp; x0 += stepSmp) {
          const x = Math.round((x0 - v.start) / spp) + 0.5;
          if (x < 0) continue;
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x, H);
          g.stroke();
        }
        g.globalAlpha = 0.3;
        for (const f of [-0.5, 0.5]) {
          g.beginPath();
          g.moveTo(0, mid - f * amp + 0.5);
          g.lineTo(W, mid - f * amp + 0.5);
          g.stroke();
        }
        g.globalAlpha = 1;

        if (editor.sel) {
          g.fillStyle = c("--selection");
          g.globalAlpha = isActive ? 1 : 0.5;
          g.fillRect((editor.sel.a - v.start) / spp, 0, (editor.sel.b - editor.sel.a) / spp, H);
          g.globalAlpha = 1;
        }

        // Vista previa del trozo que se está moviendo
        if (editor.ghost && editor.sel && t.id === editor.ghost.target) {
          const x0 = (editor.sel.a + editor.ghost.delta - v.start) / spp;
          const wpx = (editor.sel.b - editor.sel.a) / spp;
          g.fillStyle = c("--primary");
          g.globalAlpha = 0.28;
          g.fillRect(x0, 0, wpx, H);
          g.globalAlpha = 1;
          g.strokeStyle = c("--primary");
          g.lineWidth = 2;
          g.setLineDash([6, 4]);
          g.strokeRect(x0 + 1, 1, wpx - 2, H - 2);
          g.setLineDash([]);
          g.lineWidth = 1;
        }

        // Onda
        const base = c(COLORS[idx % COLORS.length]);
        const armed = recording && t.id === editor.recTrack;
        g.globalAlpha = audible ? 1 : 0.3;
        if (w.length) {
          const useBlocks = spp >= BLOCK;
          let cur = "";
          for (let x = 0; x < W; x++) {
            const s0 = Math.floor(v.start + x * spp);
            if (s0 >= w.length) break;
            if (s0 < 0) continue;
            const s1 = Math.min(w.length, Math.max(s0 + 1, Math.floor(v.start + (x + 1) * spp)));
            let mn = 1, mx = -1;
            if (useBlocks) {
              for (let b = Math.floor(s0 / BLOCK), b1 = Math.ceil(s1 / BLOCK); b < b1; b++) {
                const lo = w.peaks[b * 2], hi = w.peaks[b * 2 + 1];
                if (lo < mn) mn = lo;
                if (hi > mx) mx = hi;
              }
            } else {
              for (let i = s0; i < s1; i++) {
                const q = w.data[i];
                if (q < mn) mn = q;
                if (q > mx) mx = q;
              }
            }
            const col = mx >= 0.999 || mn <= -0.999 || armed ? c("--rec") : base;
            if (col !== cur) {
              g.fillStyle = col;
              cur = col;
            }
            const y0 = mid - Math.min(1, mx) * amp;
            const y1 = mid - Math.max(-1, mn) * amp;
            g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
          }
        } else {
          g.strokeStyle = c("--border");
          g.beginPath();
          g.moveTo(0, mid + 0.5);
          g.lineTo(W, mid + 0.5);
          g.stroke();
        }
        g.globalAlpha = 1;

        // Cursor y cabezal
        if (!editor.sel && ph == null) {
          const x = Math.round((editor.cursor - v.start) / spp) + 0.5;
          g.strokeStyle = c("--primary");
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x, H);
          g.stroke();
        }
        if (ph != null) {
          const x = Math.round((ph - v.start) / spp) + 0.5;
          g.strokeStyle = recording ? c("--rec") : c("--playhead");
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x, H);
          g.stroke();
          g.lineWidth = 1;
        }
      });
    };

    const onWheel = (ev: WheelEvent) => {
      const r = rulerBox.current!.getBoundingClientRect();
      if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        zoomAt(ev.deltaY < 0 ? 1.25 : 0.8, ev.clientX - r.left);
        return;
      }
      const overflows = scroller.scrollHeight > scroller.clientHeight + 1;
      const horizontal = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) || ev.shiftKey || !overflows;
      if (!horizontal) return; // con muchas pistas, la rueda desplaza hacia abajo
      ev.preventDefault();
      const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      view.current.start += d * view.current.spp;
      clampView();
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sampleAt = (ev: { clientX: number }) => {
    const r = rulerBox.current!.getBoundingClientRect();
    return view.current.start + (ev.clientX - r.left) * view.current.spp;
  };

  /** ¿El puntero está en un borde de la selección, dentro de ella, o fuera? */
  const hitTest = (ev: { clientX: number }): "a" | "b" | "in" | "out" => {
    const sel = editor.sel;
    if (!sel) return "out";
    const r = rulerBox.current!.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const ax = (sel.a - view.current.start) / view.current.spp;
    const bx = (sel.b - view.current.start) / view.current.spp;
    if (Math.abs(x - ax) <= 6) return "a";
    if (Math.abs(x - bx) <= 6) return "b";
    return x > ax && x < bx ? "in" : "out";
  };
  /** Pista que hay bajo el puntero (para soltar un trozo en otra pista). */
  const laneAt = (clientY: number) => {
    for (const [id, el] of boxes.current) {
      const r = el.getBoundingClientRect();
      if (clientY >= r.top && clientY < r.bottom) return id;
    }
    return null;
  };

  const tracks = e.tracks;
  return (
    <div ref={root} className="relative flex h-full flex-col overflow-y-auto select-none">
      {/* Regla (fija arriba) */}
      <div className="sticky top-0 z-10 flex shrink-0 border-b border-border bg-card" style={{ height: RULER }}>
        <div className="shrink-0 border-r border-border" style={{ width: HEAD }} />
        <div ref={rulerBox} className="relative min-w-0 flex-1">
          <canvas ref={rulerCv} className="absolute inset-0" />
        </div>
      </div>

      {tracks.map((t, idx) => {
        const active = t.id === e.active;
        return (
          <div key={t.id} className="flex min-h-[116px] flex-1 shrink-0 border-b border-border">
            <div
              onPointerDown={() => editor.setActive(t.id)}
              className={`flex shrink-0 flex-col justify-between gap-1.5 border-r border-border p-2 ${active ? "bg-lane-selected" : "bg-card"}`}
              style={{ width: HEAD, borderLeft: `3px solid var(${COLORS[idx % COLORS.length]})` }}
            >
              <div className="flex items-center gap-1">
                <input
                  value={t.name}
                  onChange={(ev) => editor.patchMeta(t.id, { name: ev.target.value })}
                  onFocus={() => editor.setActive(t.id)}
                  className="min-w-0 flex-1 rounded-md bg-transparent px-1 text-sm font-medium outline-none focus:bg-background"
                />
                <button
                  title="Quitar pista"
                  disabled={tracks.length <= 1 || e.status !== "idle"}
                  onClick={() => editor.removeTrack(t.id)}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  title="Silenciar pista"
                  onClick={() => editor.patchMeta(t.id, { mute: !t.mute })}
                  className={`h-6 w-6 rounded-full text-xs font-bold ${t.mute ? "bg-warn text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                >
                  M
                </button>
                <button
                  title="Solo: oír solo esta pista"
                  onClick={() => editor.patchMeta(t.id, { solo: !t.solo })}
                  className={`h-6 w-6 rounded-full text-xs font-bold ${t.solo ? "bg-solo text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                >
                  S
                </button>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.01}
                  value={t.vol}
                  title={`Volumen ${Math.round(t.vol * 100)}%`}
                  onChange={(ev) => editor.patchMeta(t.id, { vol: +ev.target.value })}
                  className="min-w-0 flex-1 accent-primary"
                />
              </div>
              <div className={`text-[10px] ${active ? "text-rec" : "text-transparent"}`}>● Graba y edita aquí</div>
            </div>
            <div
              ref={(el) => {
                if (el) boxes.current.set(t.id, el);
                else boxes.current.delete(t.id);
              }}
              className={`relative min-w-0 flex-1 cursor-text ${active ? "bg-lane-selected/40" : ""}`}
              onPointerDown={(ev) => {
                editor.setActive(t.id);
                if (editor.status !== "idle" || !editor.length) return;
                (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
                const hit = hitTest(ev);
                if (hit === "a" && editor.sel) drag.current = { mode: "resize", x0: ev.clientX, y0: ev.clientY, fixed: editor.sel.b, moved: false };
                else if (hit === "b" && editor.sel) drag.current = { mode: "resize", x0: ev.clientX, y0: ev.clientY, fixed: editor.sel.a, moved: false };
                else if (hit === "in") drag.current = { mode: "move", x0: ev.clientX, y0: ev.clientY, moved: false };
                else drag.current = { mode: "new", x0: ev.clientX, y0: ev.clientY, s0: sampleAt(ev), moved: false };
              }}
              onPointerMove={(ev) => {
                const d = drag.current;
                const el = ev.currentTarget as HTMLElement;
                if (!d) {
                  const h = editor.status === "idle" ? hitTest(ev) : "out";
                  el.style.cursor = h === "a" || h === "b" ? "ew-resize" : h === "in" ? "grab" : "text";
                  return;
                }
                if (Math.abs(ev.clientX - d.x0) > 3 || (d.mode === "move" && Math.abs(ev.clientY - d.y0) > 3)) d.moved = true;
                if (!d.moved) return;
                if (d.mode === "new") editor.setSel(d.s0, sampleAt(ev));
                else if (d.mode === "resize") editor.setSel(d.fixed, sampleAt(ev));
                else {
                  el.style.cursor = "grabbing";
                  editor.setGhost({ delta: (ev.clientX - d.x0) * view.current.spp, target: laneAt(ev.clientY) ?? t.id });
                }
              }}
              onPointerUp={(ev) => {
                const d = drag.current;
                drag.current = null;
                (ev.currentTarget as HTMLElement).style.cursor = "text";
                if (!d) return;
                if (d.mode === "move" && d.moved) editor.moveSelection((ev.clientX - d.x0) * view.current.spp, laneAt(ev.clientY) ?? t.id);
                else if (!d.moved) {
                  editor.setGhost(null);
                  if (editor.playing) editor.stopPlay();
                  editor.setCursor(sampleAt(ev));
                }
              }}
              onPointerCancel={() => {
                drag.current = null;
                editor.setGhost(null);
              }}
              onDoubleClick={() => editor.selectAll()}
            >
              <canvas
                ref={(el) => {
                  if (el) cvs.current.set(t.id, el);
                  else cvs.current.delete(t.id);
                }}
                className="absolute inset-0"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
});
