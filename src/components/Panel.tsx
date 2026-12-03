import { useEffect, useRef, useState } from "react";
import * as dsp from "../audio/dsp";
import { editor, useEditor } from "../audio/editor";
import { Btn, Card, Field, Range } from "./ui";
import { Download } from "lucide-react";

type Tab = "guion" | "efectos" | "historial" | "exportar";

export function Panel() {
  const [tab, setTab] = useState<Tab>("guion");
  const tabs: [Tab, string][] = [
    ["guion", "Guion"],
    ["efectos", "Efectos"],
    ["historial", "Historial"],
    ["exportar", "Exportar"],
  ];
  return (
    <aside className="flex w-[22rem] shrink-0 flex-col border-l border-border bg-card">
      <div className="flex gap-1 border-b border-border p-2">
        {tabs.map(([id, label]) => (
          <Btn key={id} active={tab === id} onClick={() => setTab(id)} className="flex-1">
            {label}
          </Btn>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {/* El guion se mantiene montado para no perder el desplazamiento */}
        <div className={tab === "guion" ? "h-full" : "hidden"}>
          <Script />
        </div>
        {tab === "efectos" && <Effects />}
        {tab === "historial" && <History />}
        {tab === "exportar" && <Export />}
      </div>
    </aside>
  );
}

/** Teleprompter: edita el guion y léelo a tu ritmo mientras grabas. */
function Script() {
  const e = useEditor();
  const text = e.script;
  const setText = (t: string) => e.setScript(t);
  const [reading, setReading] = useState(false);
  const [size, setSize] = useState(Number(localStorage.getItem("scriptSize") ?? 28));
  const [speed, setSpeed] = useState(Number(localStorage.getItem("scriptSpeed") ?? 40));
  const [auto, setAuto] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef({ speed, auto });
  live.current = { speed, auto };

  useEffect(() => localStorage.setItem("scriptSize", String(size)), [size]);
  useEffect(() => localStorage.setItem("scriptSpeed", String(speed)), [speed]);

  // Desplazamiento automático mientras se graba
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    let acc = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = (t - prev) / 1000;
      prev = t;
      if (editor.status === "rec" && live.current.auto && box.current) {
        acc += live.current.speed * dt;
        if (acc >= 1) {
          box.current.scrollTop += Math.floor(acc);
          acc -= Math.floor(acc);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex gap-1">
        <Btn variant="secondary" className="flex-1" active={!reading} onClick={() => setReading(false)}>
          Editar
        </Btn>
        <Btn variant="secondary" className="flex-1" active={reading} onClick={() => setReading(true)}>
          Leer
        </Btn>
      </div>
      {reading ? (
        <div
          ref={box}
          className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-border bg-background p-4 leading-snug whitespace-pre-wrap"
          style={{ fontSize: size }}
        >
          {text || <span className="text-muted-foreground">Escribe tu guion en «Editar».</span>}
          <div style={{ height: "60%" }} />
        </div>
      ) : (
        <textarea
          value={text}
          onChange={(ev) => setText(ev.target.value)}
          placeholder="Pega aquí el guion de tu vídeo…"
          className="min-h-0 flex-1 resize-none rounded-xl border border-border bg-background p-3 text-sm leading-relaxed outline-none focus:border-ring"
        />
      )}
      <div className="space-y-3">
        <Field label="Tamaño de letra" value={`${size}px`}>
          <Range min={16} max={64} value={size} onChange={(ev) => setSize(+ev.target.value)} />
        </Field>
        <Field label="Velocidad al grabar" value={`${speed} px/s`}>
          <Range min={5} max={150} value={speed} onChange={(ev) => setSpeed(+ev.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={auto} onChange={(ev) => setAuto(ev.target.checked)} className="accent-primary" />
          Desplazar solo mientras grabo
        </label>
        {e.status === "rec" && !reading && (
          <p className="text-xs text-warn">Cambia a «Leer» para que el guion avance mientras grabas.</p>
        )}
      </div>
    </div>
  );
}

function Effects() {
  const e = useEditor();
  const [norm, setNorm] = useState(-1);
  const [gain, setGain] = useState(3);
  const [fade, setFade] = useState(300);
  const [hp, setHp] = useState(80);
  const [thr, setThr] = useState(-45);
  const [min, setMin] = useState(0.6);
  const [keep, setKeep] = useState(0.3);
  const has = e.activeClip().wave.length > 0 && e.status === "idle" && !e.busy;
  const sr = e.sr;
  const scope = e.sel ? "la selección" : "toda la pista";

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Se aplican a <span className="font-medium text-foreground">{scope}</span> de «{e.activeName()}». Todo se puede deshacer.
      </p>

      <Card title="Voz limpia" hint="El orden que suele funcionar: graves → compresor → normalizar.">
        <Field label="Cortar graves por debajo de" value={`${hp} Hz`}>
          <Range min={40} max={200} step={5} value={hp} onChange={(ev) => setHp(+ev.target.value)} />
        </Field>
        <Btn variant="secondary" disabled={!has} onClick={() => e.process("Quitar retumbos", (s) => dsp.highpass(s, sr, hp))} className="w-full">
          Quitar retumbos
        </Btn>
        <Btn variant="secondary" disabled={!has} onClick={() => e.process("Suavizar voz", (s) => dsp.compress(s, sr))} className="w-full">
          Suavizar voz (compresor)
        </Btn>
        <Field label="Normalizar el pico a" value={`${norm} dB`}>
          <Range min={-12} max={0} step={0.5} value={norm} onChange={(ev) => setNorm(+ev.target.value)} />
        </Field>
        <Btn variant="primary" disabled={!has} onClick={() => e.process("Normalizar", (s) => dsp.normalize(s, 0, s.length, norm))} className="w-full">
          Normalizar
        </Btn>
      </Card>

      <Card title="Silencios" hint="Acorta las pausas largas entre frases.">
        <Field label="Es silencio por debajo de" value={`${thr} dB`}>
          <Range min={-70} max={-25} value={thr} onChange={(ev) => setThr(+ev.target.value)} />
        </Field>
        <Field label="Si dura más de" value={`${min.toFixed(1)} s`}>
          <Range min={0.2} max={3} step={0.1} value={min} onChange={(ev) => setMin(+ev.target.value)} />
        </Field>
        <Field label="Dejar una pausa de" value={`${keep.toFixed(1)} s`}>
          <Range min={0.05} max={1} step={0.05} value={keep} onChange={(ev) => setKeep(+ev.target.value)} />
        </Field>
        <Btn
          variant="secondary"
          disabled={!has}
          className="w-full"
          onClick={() =>
            e.process("Acortar silencios", (s) => {
              const { out, found } = dsp.removeSilences(s, sr, thr, min, keep);
              e.notify(found ? `${found} pausa${found > 1 ? "s" : ""} acortada${found > 1 ? "s" : ""}` : "No había silencios largos");
              return out;
            })
          }
        >
          Acortar silencios
        </Btn>
        <Btn variant="secondary" disabled={!has || !e.sel} onClick={() => e.process("Silenciar selección", (s) => new Float32Array(s.length))} className="w-full">
          Silenciar selección
        </Btn>
      </Card>

      <Card title="Volumen y fundidos">
        <Field label="Ganancia" value={`${gain > 0 ? "+" : ""}${gain} dB`}>
          <Range min={-24} max={24} value={gain} onChange={(ev) => setGain(+ev.target.value)} />
        </Field>
        <Btn variant="secondary" disabled={!has} onClick={() => e.process("Ganancia", (s) => dsp.gain(s, 0, s.length, gain))} className="w-full">
          Aplicar ganancia
        </Btn>
        <Field label="Duración del fundido" value={`${fade} ms`}>
          <Range min={20} max={2000} step={10} value={fade} onChange={(ev) => setFade(+ev.target.value)} />
        </Field>
        <div className="flex gap-2">
          <Btn variant="secondary" disabled={!has} className="flex-1" onClick={() => e.process("Fundido de entrada", (s) => dsp.fadeIn(s, 0, s.length, (fade / 1000) * sr))}>
            Entrada
          </Btn>
          <Btn variant="secondary" disabled={!has} className="flex-1" onClick={() => e.process("Fundido de salida", (s) => dsp.fadeOut(s, 0, s.length, (fade / 1000) * sr))}>
            Salida
          </Btn>
        </div>
      </Card>
    </div>
  );
}

function Export() {
  const e = useEditor();
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? (e.name || "locucion");
  const [format, setFormat] = useState<"wav" | "mp3">(() => (localStorage.getItem("exportFormat") === "wav" ? "wav" : "mp3"));
  const [kbps, setKbps] = useState(() => Number(localStorage.getItem("exportKbps") ?? 192));
  useEffect(() => localStorage.setItem("exportFormat", format), [format]);
  useEffect(() => localStorage.setItem("exportKbps", String(kbps)), [kbps]);
  const mb = (e.length * 2) / 1048576;
  const secs = e.length / e.sr;
  const audible = e.tracks.filter((t) => t.wave.length > 0 && !t.mute && (!e.tracks.some((x) => x.solo) || t.solo)).length;
  const est = format === "mp3" ? (secs * kbps * 1000) / 8 / 1048576 : mb;
  return (
    <div className="space-y-3">
      <Card title="Exportar audio" hint="Mezcla todas las pistas audibles (con su volumen, mute y solo). Para seguir editando luego, usa Guardar.">
        <div className="flex gap-1">
          <Btn variant="secondary" className="flex-1" active={format === "mp3"} onClick={() => setFormat("mp3")}>
            MP3
          </Btn>
          <Btn variant="secondary" className="flex-1" active={format === "wav"} onClick={() => setFormat("wav")}>
            WAV
          </Btn>
        </div>
        <p className="text-xs text-muted-foreground">
          {format === "mp3" ? "Pesa poco y vale para casi todo. Para voz, 128–192 kbps suena muy bien." : "Sin pérdida (16 bits). Ideal si lo vas a seguir editando en otro programa."}
        </p>
        {format === "mp3" && (
          <Field label="Calidad" value={`${kbps} kbps`}>
            <select
              value={kbps}
              onChange={(ev) => setKbps(+ev.target.value)}
              className="h-9 w-full rounded-full border border-border bg-card px-3 text-sm outline-none focus:border-ring"
            >
              {[96, 128, 192, 256, 320].map((k) => (
                <option key={k} value={k}>
                  {k} kbps
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Nombre">
          <input
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            className="h-9 w-full rounded-full border border-border bg-card px-3 text-sm outline-none focus:border-ring"
          />
        </Field>
        <div className="text-xs text-muted-foreground tabular-nums">
          {e.length ? `${audible} pista${audible === 1 ? "" : "s"} · ${(e.sr / 1000).toFixed(1)} kHz · ≈ ${est.toFixed(1)} MB` : "Aún no hay audio"}
        </div>
        <Btn variant="primary" icon={<Download />} disabled={!e.length || !!e.busy} onClick={() => void e.exportAudio(name, false, format, kbps)} className="w-full">
          Exportar todo
        </Btn>
        <Btn variant="secondary" icon={<Download />} disabled={!e.sel || !!e.busy} onClick={() => void e.exportAudio(name, true, format, kbps)} className="w-full">
          Exportar solo la selección
        </Btn>
      </Card>
    </div>
  );
}

/** Todos los pasos de la sesión: haz clic en uno para volver a ese punto. */
function History() {
  const e = useEditor();
  const items = e.states.map((st, i) => ({ st, i })).reverse();
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Haz clic en un paso para volver a ese punto. Si editas desde ahí, los pasos posteriores se descartan. Se guardan hasta 100 pasos (ahora {e.states.length}).
      </p>
      <ol className="space-y-1">
        {items.map(({ st, i }) => (
          <li key={i}>
            <button
              disabled={e.status !== "idle"}
              onClick={() => e.jump(i)}
              className={`flex w-full items-center gap-2 rounded-full px-3 py-1.5 text-left text-sm transition-colors disabled:opacity-50 ${
                i === e.pos
                  ? "bg-primary/15 font-medium text-primary"
                  : i > e.pos
                    ? "text-muted-foreground/60 hover:bg-muted"
                    : "hover:bg-muted"
              }`}
            >
              <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">{i}</span>
              <span className="truncate">{st.label}</span>
              {i > e.pos && <span className="ml-auto text-[10px]">rehacer</span>}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
