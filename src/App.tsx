import { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste, Copy, Crop, FolderOpen, Maximize2, Mic, Monitor, Moon, Pause, Play, Redo2,
  Plus, Repeat, Save, Scissors, Slice, Square, Sun, Trash2, Undo2, ZoomIn, ZoomOut, Scan, Video,
} from "lucide-react";
import { editor, useEditor } from "./audio/editor";
import { isTauri } from "./audio/files";
import { Clock } from "./components/Clock";
import { Meter } from "./components/Meter";
import { Panel } from "./components/Panel";
import { Timeline, type WaveHandle } from "./components/Timeline";
import { Btn, Sep } from "./components/ui";
import { VideoStudio } from "./components/VideoStudio";
import { videoState } from "./video/capture";

type Theme = "system" | "light" | "dark";

function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

function Logo() {
  return (
    <svg viewBox="0 0 1024 1024" className="size-7" aria-hidden>
      <rect width="1024" height="1024" rx="228" className="fill-primary" />
      <rect x="392" y="196" width="240" height="372" rx="120" fill="var(--primary-foreground)" />
      <g stroke="var(--primary)" strokeWidth="28" strokeLinecap="round">
        <line x1="456" y1="300" x2="568" y2="300" />
        <line x1="456" y1="372" x2="568" y2="372" />
        <line x1="456" y1="444" x2="568" y2="444" />
      </g>
      <g fill="none" stroke="var(--primary-foreground)" strokeWidth="48" strokeLinecap="round" strokeLinejoin="round">
        <path d="M298 468v36a214 214 0 0 0 428 0v-36" />
        <line x1="512" y1="718" x2="512" y2="808" />
        <line x1="410" y1="820" x2="614" y2="820" />
      </g>
    </svg>
  );
}

export default function App() {
  const e = useEditor();
  const wave = useRef<WaveHandle>(null);
  const file = useRef<HTMLInputElement>(null);
  const [vzoom, setVzoom] = useState(1);
  const [video, setVideo] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("theme") as Theme) || "system");

  useEffect(() => {
    localStorage.setItem("theme", theme);
    applyTheme(theme);
  }, [theme]);

  // Atajos de teclado
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (videoState.open) return; // la pantalla de vídeo tiene sus propios atajos
      const t = ev.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && (t as HTMLInputElement).type !== "range") return;
      const mod = ev.ctrlKey || ev.metaKey;
      const k = ev.key.toLowerCase();
      const run = (f: () => void) => {
        ev.preventDefault();
        f();
      };
      if (mod && k === "z") return run(() => (ev.shiftKey ? editor.redo() : editor.undo()));
      if (mod && k === "y") return run(() => editor.redo());
      if (mod && k === "x") return run(() => editor.cut());
      if (mod && k === "c") return run(() => editor.copy());
      if (mod && k === "v") return run(() => editor.paste());
      if (mod && k === "a") return run(() => editor.selectAll());
      if (mod && k === "o") return run(() => void editor.openDialog(file.current));
      if (mod && k === "s") return run(() => void editor.saveProject(ev.shiftKey));
      if (ev.altKey && !mod && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) {
        // Alt+←/→ empuja el trozo seleccionado 10 ms (Shift: 100 ms)
        const step = Math.round(editor.sr * (ev.shiftKey ? 0.1 : 0.01)) * (ev.key === "ArrowLeft" ? -1 : 1);
        return run(() => editor.nudge(step));
      }
      if (mod || ev.altKey) return;
      if (k === " ") return run(() => editor.togglePlay());
      if (k === "r") return run(() => void editor.toggleRecord());
      if (k === "escape") return run(() => editor.stopAll());
      if (k === "delete" || k === "backspace") return run(() => editor.delete());
      if (k === "home") return run(() => editor.setCursor(0));
      if (k === "end") return run(() => editor.setCursor(editor.length));
      if (k === "+" || k === "=") return run(() => wave.current?.zoom(1.5));
      if (k === "-") return run(() => wave.current?.zoom(1 / 1.5));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Soltar un audio sobre la ventana, y aviso al cerrar con audio sin exportar
  useEffect(() => {
    const over = (ev: DragEvent) => ev.preventDefault();
    const drop = (ev: DragEvent) => {
      ev.preventDefault();
      const f = ev.dataTransfer?.files[0];
      if (f) void editor.open(f);
    };
    const bye = (ev: BeforeUnloadEvent) => {
      if (!isTauri && ((editor.dirty && editor.length) || videoState.unsaved)) ev.preventDefault();
    };
    let unlisten: (() => void) | undefined;
    if (isTauri) {
      void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
        unlisten = await getCurrentWindow().onCloseRequested(async (ev) => {
          const unsaved = (editor.dirty && editor.length) || videoState.unsaved;
          if (unsaved && !(await confirm("Hay cambios sin guardar. ¿Salir igualmente?"))) ev.preventDefault();
        });
      });
    }
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    window.addEventListener("beforeunload", bye);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
      window.removeEventListener("beforeunload", bye);
      unlisten?.();
    };
  }, []);

  const title = `${e.name || "Sin título"}${e.dirty ? " •" : ""}`;
  useEffect(() => {
    const t = `${title} — Narra`;
    document.title = t;
    if (isTauri) void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => getCurrentWindow().setTitle(t));
  }, [title]);

  const idle = e.status === "idle";
  const hasSel = !!e.sel;
  const nextTheme: Theme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      {/* Cabecera */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-3">
        <Logo />
        <span className="text-sm font-semibold tracking-tight">Narra</span>
        <span className="ml-2 truncate text-xs text-muted-foreground">{e.length || e.name ? title : "Locuciones para tus vídeos"}</span>
        <div className="flex-1" />
        <input
          ref={file}
          type="file"
          accept=".narra,audio/*,video/*"
          hidden
          onChange={(ev) => {
            const f = ev.target.files?.[0];
            if (f) void editor.open(f);
            ev.target.value = "";
          }}
        />
        <Btn
          icon={<Video />}
          disabled={!idle || !!e.busy}
          onClick={() => {
            e.stopAll();
            setVideo(true);
          }}
          title="Grabar vídeo con la cámara, en horizontal o vertical"
        >
          Vídeo
        </Btn>
        <Btn icon={<FolderOpen />} onClick={() => void e.openDialog(file.current)} title="Abrir proyecto o audio (Ctrl+O). También puedes soltarlo en la ventana.">
          Abrir
        </Btn>
        <Btn
          icon={<Save />}
          variant={e.dirty && e.length ? "primary" : "ghost"}
          disabled={!e.length || !idle}
          onClick={() => void e.saveProject()}
          title="Guardar proyecto (Ctrl+S). Ctrl+Shift+S para «Guardar como»."
        >
          Guardar
        </Btn>
        <Btn
          icon={theme === "system" ? <Monitor /> : theme === "light" ? <Sun /> : <Moon />}
          onClick={() => setTheme(nextTheme)}
          title={`Tema: ${theme === "system" ? "automático" : theme === "light" ? "claro" : "oscuro"}`}
        />
      </header>

      {/* Barra de herramientas */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-card px-3 py-2">
        <Btn
          variant={e.status === "idle" ? "rec" : "secondary"}
          onClick={() => void e.toggleRecord()}
          disabled={e.playing || !!e.busy}
          icon={e.status === "idle" ? <Mic /> : <Square className="fill-current" />}
          className="min-w-24"
          title="Grabar / parar (R). Con una selección, regraba solo ese tramo."
        >
          {e.status === "idle" ? "Grabar" : e.status === "count" ? `${e.count}…` : "Parar"}
        </Btn>
        <Btn
          variant="secondary"
          disabled={!e.length || !idle}
          onClick={() => e.togglePlay()}
          icon={e.playing ? <Pause /> : <Play className="fill-current" />}
          title="Reproducir / pausar (Espacio)"
        >
          {e.playing ? "Pausa" : "Reproducir"}
        </Btn>
        <Btn active={e.loop} onClick={() => e.setLoop(!e.loop)} icon={<Repeat />} title="Repetir la selección" />
        <Sep />
        <Clock />
        <Sep />
        <Btn icon={<Undo2 />} disabled={!e.canUndo} onClick={() => e.undo()} title={`Deshacer${e.undoLabel ? `: ${e.undoLabel}` : ""} (Ctrl+Z)`} />
        <Btn icon={<Redo2 />} disabled={!e.canRedo} onClick={() => e.redo()} title={`Rehacer${e.redoLabel ? `: ${e.redoLabel}` : ""} (Ctrl+Shift+Z)`} />
        <Sep />
        <Btn icon={<Plus />} disabled={!idle} onClick={() => e.addTrack()} title="Añadir una pista nueva">
          Pista
        </Btn>
        <Sep />
        <Btn icon={<Scissors />} disabled={!hasSel || !idle} onClick={() => e.cut()} title="Cortar (Ctrl+X)" />
        <Btn icon={<Copy />} disabled={!hasSel} onClick={() => e.copy()} title="Copiar (Ctrl+C)" />
        <Btn icon={<ClipboardPaste />} disabled={!e.clip || !idle} onClick={() => e.paste()} title="Pegar (Ctrl+V)" />
        <Btn icon={<Crop />} disabled={!hasSel || !idle} onClick={() => e.trim()} title="Recortar todo el proyecto a la selección" />
        <Btn icon={<Slice />} disabled={!hasSel || !idle} onClick={() => e.trimTrack()} title="Recortar solo esta pista: conserva la selección en su sitio y quita el resto de la pista" />
        <Btn icon={<Trash2 />} disabled={!hasSel || !idle} onClick={() => e.delete()} title="Borrar selección (Supr)" />
        <Sep />
        <Btn icon={<ZoomOut />} onClick={() => wave.current?.zoom(1 / 1.5)} title="Alejar (−)" />
        <Btn icon={<ZoomIn />} onClick={() => wave.current?.zoom(1.5)} title="Acercar (+)" />
        <Btn icon={<Maximize2 />} onClick={() => wave.current?.fit()} title="Ver todo" />
        <Btn icon={<Scan />} disabled={!hasSel} onClick={() => wave.current?.zoomToSel()} title="Acercar a la selección" />
        <select
          value={vzoom}
          onChange={(ev) => setVzoom(+ev.target.value)}
          title="Altura de la onda (solo visual)"
          className="h-8 rounded-full border border-border bg-background px-2 text-xs outline-none"
        >
          {[1, 2, 4, 8].map((z) => (
            <option key={z} value={z}>
              Altura ×{z}
            </option>
          ))}
        </select>
      </div>

      {/* Zona principal */}
      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1 bg-lane">
          <Timeline ref={wave} vzoom={vzoom} />
          {!e.hasAudio && e.status === "idle" && !e.busy && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
              <div className="rounded-full bg-rec/15 p-5 text-rec">
                <Mic className="size-8" />
              </div>
              <p className="text-lg font-semibold">Pulsa <kbd className="rounded-md bg-muted px-1.5">R</kbd> para empezar a grabar</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Pega tu guion en el panel de la derecha, graba, y si fallas una frase selecciónala y vuelve a pulsar R para regrabar solo ese trozo.
              </p>
            </div>
          )}
          {e.status === "count" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60 text-8xl font-bold text-rec">
              {e.count}
            </div>
          )}
          {e.busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60 text-sm font-medium">{e.busy}</div>
          )}
        </main>
        <Panel />
      </div>

      {/* Entrada */}
      <footer className="flex h-12 shrink-0 items-center gap-3 border-t border-border bg-card px-3 text-sm">
        <Mic className="size-4 text-muted-foreground" />
        {e.micOn ? (
          <select
            value={e.deviceId}
            onChange={(ev) => void e.enableMic(ev.target.value)}
            disabled={e.status !== "idle"}
            className="h-8 max-w-64 rounded-full border border-border bg-background px-3 text-xs outline-none"
          >
            {e.devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Micrófono ${i + 1}`}
              </option>
            ))}
          </select>
        ) : (
          <Btn variant="secondary" onClick={() => void e.enableMic()}>
            Activar micrófono
          </Btn>
        )}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Entrada
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={e.micGain}
            onChange={(ev) => e.setGain(+ev.target.value)}
            className="w-28 accent-primary"
          />
          <span className="w-9 tabular-nums text-foreground">{Math.round(e.micGain * 100)}%</span>
        </label>
        <Meter />
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={e.countdown} onChange={(ev) => e.setCountdown(ev.target.checked)} className="accent-primary" />
          Cuenta atrás
        </label>
        <label
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
          title="Oír las otras pistas mientras grabas. Usa auriculares para que no entren al micrófono."
        >
          <input type="checkbox" checked={e.monitorOthers} onChange={(ev) => e.setMonitorOthers(ev.target.checked)} className="accent-primary" />
          Oír otras pistas
        </label>
        <label
          className="flex items-center gap-1 text-xs text-muted-foreground"
          title="Si al grabar sobre otras pistas tu voz queda un poco tarde, sube este valor para adelantarla."
        >
          Latencia
          <input
            type="number"
            min={0}
            max={500}
            value={e.latencyMs}
            onChange={(ev) => e.setLatency(+ev.target.value)}
            className="h-7 w-14 rounded-full border border-border bg-background px-2 text-xs outline-none"
          />
          ms
        </label>
      </footer>

      {video && <VideoStudio onClose={() => setVideo(false)} />}

      {e.pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm">
          <div className="w-[26rem] space-y-4 rounded-2xl border border-border bg-popover p-6 shadow-overlay">
            <h2 className="text-lg font-semibold">Sesión sin guardar</h2>
            <p className="text-sm text-muted-foreground">
              Narra se cerró con trabajo sin guardar
              {e.pending.name ? ` en «${e.pending.name}»` : ""}
              {e.pending.savedAt ? ` (autoguardado a las ${new Date(e.pending.savedAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })})` : ""}
              . ¿Quieres recuperarlo?
            </p>
            <div className="flex gap-2">
              <Btn variant="primary" className="flex-1" onClick={() => e.restoreRecovery()}>
                Recuperar
              </Btn>
              <Btn variant="secondary" className="flex-1" onClick={() => e.discardRecovery()}>
                Descartar
              </Btn>
            </div>
          </div>
        </div>
      )}

      {e.toast && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 rounded-full border border-border bg-popover px-4 py-2 text-sm shadow-overlay">
          {e.toast}
        </div>
      )}
    </div>
  );
}
