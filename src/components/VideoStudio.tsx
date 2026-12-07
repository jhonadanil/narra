import { useEffect, useRef, useState } from "react";
import { Download, RectangleHorizontal, RectangleVertical, Square, Trash2, Video, X } from "lucide-react";
import { useEditor } from "../audio/editor";
import { saveBytes } from "../audio/files";
import { openCapture, SIZE, videoState, type Capture, type Orient } from "../video/capture";
import { Btn, Sep } from "./ui";

type Phase = "opening" | "ready" | "count" | "rec" | "done";
type Take = { blob: Blob; url: string };

const clockText = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const select = "h-8 max-w-52 rounded-full border border-border bg-background px-3 text-xs outline-none disabled:opacity-40";

/** Grabar vídeo con la cámara, en horizontal o vertical, con el guion encima de la imagen. */
export function VideoStudio({ onClose }: { onClose: () => void }) {
  const e = useEditor();
  const [orient, setOrient] = useState<Orient>(() => (localStorage.getItem("videoOrient") === "v" ? "v" : "h"));
  const [cameraId, setCameraId] = useState(() => localStorage.getItem("camera") ?? "");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [phase, setPhase] = useState<Phase>("opening");
  const [error, setError] = useState("");
  const [count, setCount] = useState(0);
  const [secs, setSecs] = useState(0);
  const [mirror, setMirror] = useState(true);
  const [prompter, setPrompter] = useState(true);
  const [take, setTake] = useState<Take | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const script = useRef<HTMLDivElement>(null);
  const capture = useRef<Capture | null>(null);
  const stopper = useRef<(() => Promise<Blob>) | null>(null);
  const countTimer = useRef(0);

  const stop = async () => {
    const end = stopper.current;
    if (!end) return;
    stopper.current = null;
    const blob = await end();
    videoState.unsaved = true;
    setTake({ blob, url: URL.createObjectURL(blob) });
    setPhase("done");
  };

  const begin = () => {
    try {
      stopper.current = capture.current!.record();
    } catch (err) {
      e.notify(`No se pudo grabar: ${(err as Error).message}`);
      return setPhase("ready");
    }
    if (script.current) script.current.scrollTop = 0;
    setSecs(0);
    setPhase("rec");
  };

  const toggle = () => {
    if (phase === "rec") return void stop();
    if (phase === "count") {
      clearInterval(countTimer.current);
      return setPhase("ready");
    }
    if (phase !== "ready") return;
    if (!e.countdown) return begin();
    let n = 3;
    setCount(n);
    setPhase("count");
    countTimer.current = window.setInterval(() => {
      if (--n) return setCount(n);
      clearInterval(countTimer.current);
      begin();
    }, 1000);
  };

  const discard = () => {
    if (take) URL.revokeObjectURL(take.url);
    videoState.unsaved = false;
    setTake(null);
    setPhase(capture.current ? "ready" : "opening");
  };

  const save = async () => {
    if (!take) return;
    const ext = take.blob.type.startsWith("video/mp4") ? "mp4" : "webm";
    const name = `${e.name || "video"}-${orient === "v" ? "vertical" : "horizontal"}.${ext}`;
    try {
      const bytes = new Uint8Array(await take.blob.arrayBuffer());
      const path = await saveBytes(bytes, name, [{ name: "Vídeo", extensions: [ext] }]);
      if (!path) return;
      videoState.unsaved = false;
      e.notify(`Vídeo guardado · ${(take.blob.size / 1048576).toFixed(1)} MB`);
    } catch (err) {
      e.notify(`No se pudo guardar: ${(err as Error).message ?? err}`);
    }
  };

  const close = async () => {
    if (phase === "rec") return;
    if (videoState.unsaved && !(await confirm("El vídeo no está guardado. ¿Descartarlo?"))) return;
    clearInterval(countTimer.current);
    if (take) URL.revokeObjectURL(take.url);
    videoState.unsaved = false;
    onClose();
  };

  useEffect(() => {
    videoState.open = true;
    return () => {
      videoState.open = false;
      clearInterval(countTimer.current);
    };
  }, []);

  // Abrir la cámara (y volver a abrirla si cambia el formato o el dispositivo)
  useEffect(() => {
    let dead = false;
    let mine: Capture | null = null;
    setError("");
    setPhase((p) => (p === "done" ? p : "opening"));
    openCapture(canvas.current!, { orient, cameraId, micId: e.deviceId, gain: e.micGain, onLost: () => void stop() })
      .then(async (c) => {
        if (dead) return c.close();
        capture.current = mine = c;
        setPhase((p) => (p === "done" ? p : "ready"));
        setDevices(await navigator.mediaDevices.enumerateDevices());
      })
      .catch((err: Error) => {
        if (dead) return;
        setError(
          err.name === "NotAllowedError"
            ? "Narra no tiene permiso para usar la cámara o el micrófono."
            : err.name === "NotFoundError"
              ? "No se encontró ninguna cámara o micrófono."
              : `No se pudo abrir la cámara: ${err.message}`,
        );
      });
    return () => {
      dead = true;
      mine?.close();
      capture.current = null;
    };
  }, [orient, cameraId, e.deviceId]);

  // Cronómetro y desplazamiento del guion mientras se graba
  useEffect(() => {
    if (phase !== "rec") return;
    const speed = Number(localStorage.getItem("scriptSpeed") ?? 40);
    const start = performance.now();
    let raf = 0;
    let moved = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const s = Math.max(0, (t - start) / 1000);
      setSecs(Math.floor(s));
      const px = Math.floor(s * speed) - moved;
      if (px > 0 && script.current) {
        script.current.scrollTop += px;
        moved += px;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
      if (ev.key.toLowerCase() === "r") {
        ev.preventDefault();
        toggle();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        if (phase === "rec" || phase === "count") toggle();
        else void close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const busy = phase === "rec" || phase === "count" || phase === "done";
  const choose = (o: Orient) => {
    localStorage.setItem("videoOrient", o);
    setOrient(o);
  };
  const { w, h } = SIZE[orient];
  const options = (kind: MediaDeviceKind, fallback: string) =>
    devices
      .filter((d) => d.kind === kind)
      .map((d, i) => (
        <option key={d.deviceId} value={d.deviceId}>
          {d.label || `${fallback} ${i + 1}`}
        </option>
      ));

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2">
        <Btn variant="secondary" icon={<RectangleHorizontal />} active={orient === "h"} disabled={busy} onClick={() => choose("h")} title="16:9, para YouTube">
          Horizontal
        </Btn>
        <Btn variant="secondary" icon={<RectangleVertical />} active={orient === "v"} disabled={busy} onClick={() => choose("v")} title="9:16, para Reels, TikTok y Shorts">
          Vertical
        </Btn>
        <Sep />
        <select
          value={cameraId}
          disabled={busy}
          onChange={(ev) => {
            localStorage.setItem("camera", ev.target.value);
            setCameraId(ev.target.value);
          }}
          title="Cámara"
          className={select}
        >
          {!cameraId && <option value="">Cámara predeterminada</option>}
          {options("videoinput", "Cámara")}
        </select>
        <select value={e.deviceId} disabled={busy} onChange={(ev) => void e.enableMic(ev.target.value)} title="Micrófono" className={select}>
          {!e.deviceId && <option value="">Micrófono predeterminado</option>}
          {options("audioinput", "Micrófono")}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Solo cambia la vista previa: el vídeo se graba sin voltear.">
          <input type="checkbox" checked={mirror} onChange={(ev) => setMirror(ev.target.checked)} className="accent-primary" />
          Espejo
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="El guion no sale en el vídeo. La velocidad y el tamaño se ajustan en la pestaña Guion.">
          <input type="checkbox" checked={prompter} onChange={(ev) => setPrompter(ev.target.checked)} className="accent-primary" />
          Guion
        </label>
        <div className="flex-1" />
        <Btn icon={<X />} disabled={phase === "rec"} onClick={() => void close()} title="Volver al audio (Esc)">
          Cerrar
        </Btn>
      </div>

      <div className="min-h-0 flex-1 p-4">
        <div className="flex size-full items-center justify-center [container-type:size]">
          <div
            className="relative overflow-hidden rounded-xl bg-black"
            style={{ width: `min(100cqw, 100cqh * ${w / h})`, aspectRatio: `${w} / ${h}` }}
          >
            <canvas ref={canvas} className={`size-full ${mirror ? "-scale-x-100" : ""}`} />
            {take && <video src={take.url} controls className="absolute inset-0 size-full bg-black" />}
            {!take && prompter && e.script && (
              <div
                ref={script}
                className="absolute inset-x-0 top-0 h-2/5 overflow-y-auto bg-black/55 px-4 py-3 text-center leading-snug whitespace-pre-wrap text-white"
                style={{ fontSize: Number(localStorage.getItem("scriptSize") ?? 28) }}
              >
                {e.script}
                <div style={{ height: "80%" }} />
              </div>
            )}
            {phase === "count" && <div className="absolute inset-0 flex items-center justify-center text-8xl font-bold text-white">{count}</div>}
            {(error || phase === "opening") && !take && (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">{error || "Abriendo la cámara…"}</div>
            )}
          </div>
        </div>
      </div>

      <div className="flex h-14 shrink-0 items-center justify-center gap-3 border-t border-border bg-card px-3">
        {phase === "done" ? (
          <>
            <Btn variant="primary" icon={<Download />} onClick={() => void save()}>
              Guardar vídeo
            </Btn>
            <Btn variant="secondary" icon={<Trash2 />} onClick={discard}>
              Descartar y grabar otro
            </Btn>
          </>
        ) : (
          <>
            <Btn
              variant={phase === "rec" ? "secondary" : "rec"}
              icon={phase === "rec" ? <Square className="fill-current" /> : <Video />}
              disabled={phase === "opening"}
              onClick={toggle}
              className="min-w-28"
              title="Grabar / parar (R)"
            >
              {phase === "rec" ? "Parar" : phase === "count" ? "Cancelar" : "Grabar"}
            </Btn>
            <span className={`text-sm font-medium tabular-nums ${phase === "rec" ? "text-rec" : "text-muted-foreground"}`}>
              {clockText(phase === "rec" ? secs : 0)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
