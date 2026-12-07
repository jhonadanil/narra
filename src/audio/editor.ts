import { useSyncExternalStore } from "react";
import * as dsp from "./dsp";
import { baseName, isTauri, pickFile, saveBytes } from "./files";
import { Player, type PlayItem } from "./player";
import { decodeProject, encodeProject, type Project } from "./project";
import { Recorder } from "./recorder";
import * as recovery from "./recovery";
import { Wave, gainToDb } from "./wave";

export type Sel = { a: number; b: number };
export type Status = "idle" | "count" | "rec";

/** Lo que entra en el historial: solo el audio de cada pista (las ondas son inmutables, así que es barato). */
type Clip = { id: number; wave: Wave };
/** Lo que no se deshace: nombre, volumen, mute y solo. */
type Meta = { name: string; vol: number; mute: boolean; solo: boolean };
export type Track = Clip & Meta;
type State = { label: string; clips: Clip[] };

const MAX_STATES = 100;
const MAX_BYTES = 800e6; // memoria máxima de audio distinto que guarda el historial
const AUTOSAVE_MS = 30_000;

export class Editor {
  sr = 48000;
  states: State[] = [];
  pos = 0;
  meta = new Map<number, Meta>();
  active = 0;
  sel: Sel | null = null;
  cursor = 0;
  clip: Float32Array | null = null;
  status: Status = "idle";
  count = 0;
  playing = false;
  busy = "";
  toast = "";
  loop = false;
  micOn = false;
  devices: MediaDeviceInfo[] = [];
  deviceId = localStorage.getItem("mic") ?? "";
  micGain = Number(localStorage.getItem("micGain") ?? 1);
  countdown = localStorage.getItem("countdown") !== "0";
  monitorOthers = localStorage.getItem("monitorOthers") !== "0";
  latencyMs = Number(localStorage.getItem("latencyMs") ?? 0);
  filePath: string | null = null;
  name = "";
  dirty = false;
  script = localStorage.getItem("script") ?? "";
  live: Wave | null = null;
  /** Vista previa mientras se arrastra un trozo: desplazamiento en muestras y pista de destino. */
  ghost: { delta: number; target: number } | null = null;
  recTrack = 0;
  fitToken = 0;
  /** Sesión sin guardar encontrada al arrancar (hay que decidir si restaurarla). */
  pending: Project | null = null;
  version = 0;

  rec = new Recorder();
  player = new Player();
  private nextId = 1;
  private trackCount = 0;
  private changeId = 0;
  private savedChange = 0;
  private autosaving = false;
  private recA = 0;
  private recB = 0;
  private recReplace = false;
  private countTimer?: number;
  private toastTimer?: number;
  private listeners = new Set<() => void>();

  constructor() {
    const first = this.makeClip();
    this.states = [{ label: "Inicio", clips: [first] }];
    this.active = first.id;
    this.player.onEnd = () => {
      this.playing = false;
      this.emit();
    };
    this.rec.onChunk = (c) => this.live?.append(c);
    setInterval(() => void this.autosave(), AUTOSAVE_MS);
    document.addEventListener("visibilitychange", () => document.hidden && void this.autosave());
    void recovery.read().then((r) => {
      if (!r) return;
      try {
        const p = decodeProject(r.bytes);
        if (p.tracks.some((t) => t.samples.length)) {
          this.pending = p;
          this.emit();
        } else void recovery.clear();
      } catch {
        void recovery.clear();
      }
    });
  }

  // ---- store ----
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;
  emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }
  private changed() {
    this.dirty = true;
    this.changeId++;
    this.emit();
  }
  notify(text: string) {
    this.toast = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast = "";
      this.emit();
    }, 3200);
    this.emit();
  }

  // ---- pistas ----
  private emptyWave() {
    return new Wave(this.sr, new Float32Array(0));
  }
  private makeClip(name?: string): Clip {
    const id = this.nextId++;
    this.meta.set(id, { name: name ?? `Pista ${++this.trackCount}`, vol: 1, mute: false, solo: false });
    return { id, wave: this.emptyWave() };
  }
  get clips() {
    return this.states[this.pos].clips;
  }
  get tracks(): Track[] {
    return this.clips.map((c) => ({ ...c, ...this.meta.get(c.id)! }));
  }
  activeClip() {
    return this.clips.find((c) => c.id === this.active) ?? this.clips[0];
  }
  activeName() {
    return this.meta.get(this.activeClip().id)?.name ?? "";
  }
  /** Onda que se dibuja ahora para una pista (la grabación en vivo o el documento). */
  waveOf(id: number) {
    if (this.live && id === this.recTrack) return this.live;
    return this.clips.find((c) => c.id === id)?.wave ?? this.emptyWave();
  }
  /** Duración del proyecto en muestras (la pista más larga). */
  get length() {
    return Math.max(0, ...this.clips.map((c) => c.wave.length), this.live?.length ?? 0);
  }
  get hasAudio() {
    return this.clips.some((c) => c.wave.length > 0);
  }
  private gainOf(id: number) {
    const m = this.meta.get(id);
    if (!m || m.mute) return 0;
    const anySolo = this.clips.some((c) => this.meta.get(c.id)?.solo);
    return anySolo && !m.solo ? 0 : m.vol;
  }
  setActive(id: number) {
    if (this.status !== "idle" || id === this.active) return;
    this.active = id;
    this.emit();
  }
  addTrack() {
    if (this.status !== "idle") return;
    const c = this.makeClip();
    this.commit("Añadir pista", [...this.clips, c]);
    this.active = c.id;
    this.emit();
  }
  removeTrack(id: number) {
    if (this.status !== "idle") return;
    // Si es la única pista, se sustituye por una vacía.
    const name = this.meta.get(id)?.name ?? "pista";
    this.stopPlay();
    const rest = this.clips.filter((c) => c.id !== id);
    if (!rest.length) {
      this.trackCount = 0;
      rest.push(this.makeClip());
    }
    this.commit(`Quitar «${name}»`, rest, null);
    if (this.active === id) this.active = this.clips[0].id;
    this.emit();
  }
  private mixChanged() {
    if (this.playing || this.status === "rec") for (const c of this.clips) this.player.setGain(c.id, this.gainOf(c.id));
    this.changed();
  }
  patchMeta(id: number, p: Partial<Meta>) {
    const m = this.meta.get(id);
    if (!m) return;
    Object.assign(m, p);
    this.mixChanged();
  }

  // ---- lectura ----
  get canUndo() {
    return this.pos > 0 && this.status === "idle";
  }
  get canRedo() {
    return this.pos < this.states.length - 1 && this.status === "idle";
  }
  /** Rango sobre el que actúan los efectos: la selección o toda la pista activa. */
  range(): [number, number] {
    const len = this.activeClip().wave.length;
    return this.sel ? [this.sel.a, Math.min(this.sel.b, len)] : [0, len];
  }
  playhead() {
    if (this.status === "rec" && this.live) return this.live.length;
    return this.player.position();
  }

  // ---- selección ----
  setCursor(p: number) {
    this.cursor = Math.max(0, Math.min(this.length, Math.round(p)));
    this.sel = null;
    this.emit();
  }
  setSel(a: number, b: number) {
    const lo = Math.max(0, Math.round(Math.min(a, b)));
    const hi = Math.min(this.length, Math.round(Math.max(a, b)));
    this.sel = hi > lo ? { a: lo, b: hi } : null;
    this.cursor = lo;
    this.emit();
  }
  selectAll() {
    if (this.length) this.setSel(0, this.length);
  }

  // ---- historial ----
  private commit(label: string, clips: Clip[], sel: Sel | null = this.sel, cursor = this.cursor) {
    const next = this.states.slice(0, this.pos + 1);
    next.push({ label, clips });
    this.states = next;
    this.pos = next.length - 1;
    this.trimHistory();
    this.sel = sel;
    this.cursor = Math.max(0, Math.min(this.length, cursor));
    this.changed();
  }
  private trimHistory() {
    const bytes = () => {
      const seen = new Set<Wave>();
      let n = 0;
      for (const s of this.states) for (const c of s.clips) if (!seen.has(c.wave)) (seen.add(c.wave), (n += c.wave.length * 4));
      return n;
    };
    while (this.states.length > 2 && (this.states.length > MAX_STATES || bytes() > MAX_BYTES)) {
      this.states.shift();
      this.pos--;
    }
  }
  /** Va a un punto cualquiera del historial. */
  jump(i: number) {
    if (this.status !== "idle" || i < 0 || i >= this.states.length || i === this.pos) return;
    this.stopPlay();
    this.pos = i;
    if (!this.clips.some((c) => c.id === this.active)) this.active = this.clips[0].id;
    this.sel = null;
    this.cursor = Math.min(this.cursor, this.length);
    this.changed();
  }
  undo() {
    this.jump(this.pos - 1);
  }
  redo() {
    this.jump(this.pos + 1);
  }
  get undoLabel() {
    return this.pos > 0 ? this.states[this.pos].label : "";
  }
  get redoLabel() {
    return this.pos < this.states.length - 1 ? this.states[this.pos + 1].label : "";
  }

  // ---- edición (sobre la pista activa) ----
  private withWave(label: string, samples: Float32Array, sel: Sel | null, cursor: number, id = this.active) {
    const c = this.activeClip();
    const tid = this.clips.some((x) => x.id === id) ? id : c.id;
    this.commit(label, this.clips.map((x) => (x.id === tid ? { id: tid, wave: new Wave(this.sr, samples) } : x)), sel, cursor);
  }

  /** Sustituye la selección (o toda la pista activa) por el resultado de `fn`. */
  async process(label: string, fn: (seg: Float32Array) => Float32Array | Promise<Float32Array>) {
    const c = this.activeClip();
    if (!c.wave.length || this.status !== "idle") return;
    const [a, b] = this.range();
    if (b <= a) return;
    this.stopPlay();
    const hadSel = !!this.sel;
    const s = c.wave.samples();
    const id = c.id;
    this.busy = `${label}…`;
    this.emit();
    try {
      const out = await fn(s.slice(a, b));
      this.withWave(label, dsp.insert(s, a, out, b), hadSel ? { a, b: a + out.length } : null, hadSel ? a : this.cursor, id);
    } catch (e) {
      this.notify(`No se pudo aplicar: ${(e as Error).message}`);
    } finally {
      this.busy = "";
      this.emit();
    }
  }

  delete() {
    if (!this.sel || this.status !== "idle") return;
    const s = this.activeClip().wave.samples();
    const a = this.sel.a;
    const b = Math.min(this.sel.b, s.length);
    if (b <= a) return;
    this.stopPlay();
    this.withWave("Borrar", dsp.cut(s, a, b), null, a);
  }
  copy() {
    if (!this.sel) return;
    this.clip = this.activeClip().wave.samples().slice(this.sel.a, this.sel.b);
    this.notify("Copiado");
  }
  cut() {
    if (!this.sel) return;
    this.copy();
    this.delete();
  }
  paste() {
    if (!this.clip || this.status !== "idle") return;
    const s = this.activeClip().wave.samples();
    const a = this.sel?.a ?? this.cursor;
    const b = Math.min(this.sel?.b ?? this.cursor, s.length);
    const base = a > s.length ? dsp.insert(s, s.length, new Float32Array(a - s.length)) : s;
    this.withWave("Pegar", dsp.insert(base, a, this.clip, Math.max(a, b)), null, a + this.clip.length);
  }
  setGhost(g: { delta: number; target: number } | null) {
    this.ghost = g;
  }

  /**
   * Mueve el audio seleccionado `delta` muestras (y opcionalmente a otra pista).
   * Donde estaba queda en silencio; donde cae sustituye lo que hubiera. Se puede deshacer.
   */
  moveSelection(delta: number, targetId = this.active) {
    this.ghost = null;
    if (!this.sel || this.status !== "idle") return;
    const srcId = this.active;
    const src = this.activeClip();
    const a = this.sel.a;
    const b = Math.min(this.sel.b, src.wave.length);
    const newA = Math.max(0, Math.round(a + delta));
    if (b <= a || (newA === a && targetId === srcId)) return;
    const target = this.clips.find((c) => c.id === targetId);
    if (!target) return;
    this.stopPlay();
    const seg = src.wave.samples().slice(a, b);
    const srcOut = new Float32Array(src.wave.samples());
    srcOut.fill(0, a, b);
    const base = targetId === srcId ? srcOut : target.wave.samples();
    const dst = new Float32Array(Math.max(base.length, newA + seg.length));
    dst.set(base);
    dst.set(seg, newA);
    const label = targetId === srcId ? "Mover" : "Mover a otra pista";
    this.commit(
      label,
      this.clips.map((c) =>
        c.id === targetId ? { id: c.id, wave: new Wave(this.sr, dst) } : c.id === srcId ? { id: c.id, wave: new Wave(this.sr, srcOut) } : c,
      ),
      { a: newA, b: newA + seg.length },
      newA,
    );
    this.active = targetId;
    this.emit();
  }

  /** Empuja el trozo seleccionado a pasos (teclado). */
  nudge(deltaSamples: number) {
    if (this.sel) this.moveSelection(deltaSamples, this.active);
  }

  /**
   * Recorta SOLO la pista activa: conserva la selección en su sitio y quita el resto de esa pista
   * (el resto del proyecto no se mueve, así que todo sigue sincronizado).
   */
  trimTrack() {
    if (!this.sel || this.status !== "idle") return;
    const s = this.activeClip().wave.samples();
    const a = this.sel.a;
    const b = Math.min(this.sel.b, s.length);
    if (b <= a) return;
    this.stopPlay();
    const out = new Float32Array(b);
    out.set(s.subarray(a, b), a);
    this.withWave("Recortar pista", out, this.sel, a);
  }

  /** Conserva solo la selección en todas las pistas. */
  trim() {
    if (!this.sel || this.status !== "idle") return;
    const { a, b } = this.sel;
    this.stopPlay();
    this.commit("Recortar", this.clips.map((c) => ({ id: c.id, wave: new Wave(this.sr, c.wave.samples().slice(Math.min(a, c.wave.length), Math.min(b, c.wave.length))) })), null, 0);
  }

  // ---- proyectos y ficheros ----
  setScript(t: string) {
    this.script = t;
    localStorage.setItem("script", t);
    if (this.hasAudio) this.changed();
    else this.emit();
  }

  private async confirmDiscard() {
    // En Tauri, confirm() devuelve una promesa: sin await siempre contaría como «sí».
    return !this.dirty || !this.hasAudio || (await confirm("Hay cambios sin guardar. ¿Quieres descartarlos?"));
  }

  private loadProject(p: Project, path: string | null) {
    this.stopPlay();
    this.meta.clear();
    this.nextId = 1;
    this.trackCount = 0;
    this.sr = p.sr;
    const clips = p.tracks.map((t) => {
      const id = this.nextId++;
      this.trackCount++;
      this.meta.set(id, { name: t.name, vol: t.vol, mute: t.mute, solo: t.solo });
      return { id, wave: new Wave(p.sr, t.samples) };
    });
    if (!clips.length) clips.push(this.makeClip());
    this.states = [{ label: "Proyecto abierto", clips }];
    this.pos = 0;
    this.active = clips[0].id;
    this.sel = null;
    this.cursor = 0;
    this.script = p.script;
    localStorage.setItem("script", p.script);
    this.filePath = path;
    this.name = p.name;
    this.fitToken++;
  }

  /** Abre un proyecto .narra (reemplaza todo) o un audio (entra como pista nueva). */
  async open(file: File, path: string | null = null) {
    if (this.status !== "idle") return;
    this.busy = "Abriendo…";
    this.emit();
    try {
      if (/\.narra$/i.test(file.name)) {
        if (!(await this.confirmDiscard())) return;
        const p = decodeProject(new Uint8Array(await file.arrayBuffer()));
        this.loadProject({ ...p, name: p.name || baseName(file.name) }, path);
        this.dirty = false;
        this.savedChange = this.changeId;
        void recovery.clear();
        this.emit();
      } else {
        const fresh = !this.hasAudio;
        const { samples, sr } = await dsp.decodeToMono(file, fresh ? undefined : this.sr);
        this.stopPlay();
        const title = baseName(file.name);
        if (fresh) {
          this.sr = sr;
          const c = this.activeClip();
          this.meta.get(c.id)!.name = title;
          this.commit("Abrir audio", this.clips.map((x) => (x.id === c.id ? { id: c.id, wave: new Wave(sr, samples) } : { id: x.id, wave: this.emptyWave() })), null, 0);
          if (!this.name) this.name = title;
        } else {
          const c = this.makeClip(title);
          this.commit("Importar audio", [...this.clips, { id: c.id, wave: new Wave(this.sr, samples) }], null, 0);
          this.active = c.id;
        }
        this.fitToken++;
        this.emit();
      }
    } catch (e) {
      this.notify(`No se pudo abrir: ${(e as Error).message || "archivo no válido"}`);
    } finally {
      this.busy = "";
      this.emit();
    }
  }

  async openDialog(browserInput?: HTMLInputElement | null) {
    if (!isTauri) return browserInput?.click();
    const r = await pickFile([{ name: "Proyecto o audio", extensions: ["narra", "wav", "mp3", "ogg", "flac", "m4a", "aac", "mp4", "mov", "webm"] }]);
    if (r) await this.open(r.file, /\.narra$/i.test(r.path) ? r.path : null);
  }

  /** Estado actual como proyecto. Si se está grabando, incluye lo grabado hasta ahora. */
  private snapshot(): Project {
    return {
      sr: this.sr,
      script: this.script,
      name: this.name,
      filePath: this.filePath,
      savedAt: Date.now(),
      tracks: this.clips.map((c) => {
        const m = this.meta.get(c.id)!;
        const base = c.wave.samples();
        const samples = this.live && c.id === this.recTrack ? this.applyTake(base, this.takeSamples()) : base;
        return { name: m.name, vol: m.vol, mute: m.mute, solo: m.solo, samples };
      }),
    };
  }

  async saveProject(saveAs = false) {
    if (!this.hasAudio || this.status !== "idle") return;
    try {
      const bytes = encodeProject(this.snapshot());
      const path = await saveBytes(bytes, `${this.name || "locucion"}.narra`, [{ name: "Proyecto de Narra", extensions: ["narra"] }], saveAs ? null : this.filePath);
      if (!path) return;
      this.filePath = isTauri ? path : null;
      this.name = baseName(path);
      this.dirty = false;
      this.savedChange = this.changeId;
      void recovery.clear();
      this.notify(`Guardado ${this.name}.narra`);
    } catch (e) {
      this.notify(`No se pudo guardar: ${(e as Error).message ?? e}`);
    }
  }

  // ---- autoguardado ----
  async autosave() {
    if (this.autosaving || this.pending || this.busy) return;
    const recording = this.status === "rec" && !!this.live;
    if (!recording && (!this.dirty || this.changeId === this.savedChange || !this.hasAudio)) return;
    this.autosaving = true;
    const change = this.changeId;
    try {
      await recovery.write(encodeProject(this.snapshot()));
      if (!recording) this.savedChange = change;
    } catch {
      /* el autoguardado nunca debe molestar */
    } finally {
      this.autosaving = false;
    }
  }
  restoreRecovery() {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.loadProject(p, p.filePath);
    this.changed(); // sigue sin guardar en su archivo
    this.notify("Sesión restaurada");
  }
  discardRecovery() {
    this.pending = null;
    void recovery.clear();
    this.emit();
  }

  /** Mezcla de todas las pistas audibles (con su volumen) en el rango dado. */
  private mixdown(from: number, to: number) {
    const out = new Float32Array(Math.max(0, to - from));
    for (const c of this.clips) {
      const g = this.gainOf(c.id);
      if (!g) continue;
      const s = c.wave.data;
      const end = Math.min(to, c.wave.length);
      for (let i = from; i < end; i++) out[i - from] += s[i] * g;
    }
    return out;
  }

  async exportAudio(name: string, onlySel: boolean, format: "wav" | "mp3", kbps = 192) {
    if (!this.hasAudio || this.busy) return;
    const [a, b] = onlySel && this.sel ? [this.sel.a, this.sel.b] : [0, this.length];
    const mix = this.mixdown(a, b);
    let peak = 0;
    for (let i = 0; i < mix.length; i++) peak = Math.max(peak, Math.abs(mix[i]));
    let note = "";
    if (peak > 0.999) {
      const g = 0.999 / peak;
      for (let i = 0; i < mix.length; i++) mix[i] *= g;
      note = ` (bajado ${gainToDb(1 / g).toFixed(1)} dB para no saturar)`;
    }
    try {
      let blob: Blob;
      if (format === "mp3") {
        this.busy = "Codificando MP3…";
        this.emit();
        blob = await dsp.encodeMp3(mix, this.sr, kbps);
      } else blob = dsp.encodeWav(mix, this.sr);
      this.busy = "";
      this.emit();
      const file = `${name.trim() || "locucion"}.${format}`;
      const path = await saveBytes(new Uint8Array(await blob.arrayBuffer()), file, [
        format === "mp3" ? { name: "Audio MP3", extensions: ["mp3"] } : { name: "Audio WAV", extensions: ["wav"] },
      ]);
      if (path) this.notify(`Exportado ${baseName(path)}.${format} · ${(blob.size / 1048576).toFixed(1)} MB${note}`);
    } catch (e) {
      this.notify(`No se pudo exportar: ${(e as Error).message ?? e}`);
    } finally {
      this.busy = "";
      this.emit();
    }
  }

  // ---- micrófono ----
  async enableMic(deviceId = this.deviceId, sr?: number) {
    try {
      const id = await this.rec.open(deviceId || undefined, this.micGain, sr);
      this.micOn = true;
      this.deviceId = id ?? deviceId;
      this.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      localStorage.setItem("mic", this.deviceId);
    } catch (e) {
      this.micOn = false;
      const name = (e as DOMException).name;
      this.notify(
        name === "NotAllowedError"
          ? "Permiso de micrófono denegado: actívalo en la configuración de Windows"
          : name === "NotFoundError"
            ? "No se encontró ningún micrófono"
            : `No se pudo abrir el micrófono (${name})`,
      );
    }
    this.emit();
  }
  setGain(g: number) {
    this.micGain = g;
    this.rec.setGain(g);
    localStorage.setItem("micGain", String(g));
    this.emit();
  }
  setCountdown(on: boolean) {
    this.countdown = on;
    localStorage.setItem("countdown", on ? "1" : "0");
    this.emit();
  }
  setMonitorOthers(on: boolean) {
    this.monitorOthers = on;
    localStorage.setItem("monitorOthers", on ? "1" : "0");
    this.emit();
  }
  setLatency(ms: number) {
    this.latencyMs = Math.max(0, Math.min(500, ms || 0));
    localStorage.setItem("latencyMs", String(this.latencyMs));
    this.emit();
  }

  // ---- grabar ----
  async toggleRecord() {
    if (this.status === "rec") return this.stopRecord();
    if (this.status === "count") return this.cancelCount();
    this.stopPlay();
    const wantSr = this.hasAudio ? this.sr : undefined;
    if (!this.rec.isOpen || (wantSr && this.rec.sampleRate !== wantSr)) await this.enableMic(this.deviceId, wantSr);
    if (!this.rec.isOpen) return;
    if (this.hasAudio && this.rec.sampleRate !== this.sr) return this.notify("El micrófono no admite la frecuencia de este proyecto");
    if (this.countdown) {
      this.status = "count";
      this.count = 3;
      this.emit();
      const tick = () => {
        this.count--;
        if (this.count <= 0) void this.startRecord();
        else {
          this.emit();
          this.countTimer = window.setTimeout(tick, 1000);
        }
      };
      this.countTimer = window.setTimeout(tick, 1000);
    } else void this.startRecord();
  }
  private cancelCount() {
    clearTimeout(this.countTimer);
    this.status = "idle";
    this.emit();
  }
  private async startRecord() {
    if (!this.hasAudio) {
      this.sr = this.rec.sampleRate;
      this.clips.forEach((c) => (c.wave.sr = this.sr));
    }
    const target = this.activeClip();
    const s = target.wave.samples();
    this.recTrack = target.id;
    this.recReplace = !!this.sel;
    this.recA = this.sel?.a ?? this.cursor;
    this.recB = this.sel ? Math.min(this.sel.b, s.length) : this.recA;
    const live = new Wave(this.sr);
    live.append(s.subarray(0, Math.min(this.recA, s.length)));
    if (this.recA > s.length) live.append(new Float32Array(this.recA - s.length));
    this.live = live;
    this.status = "rec";
    this.sel = null;
    this.changeId++;
    this.dirty = true;
    this.rec.capture(true);
    this.emit();
    // Oír las demás pistas mientras se graba (usa auriculares para que no entren al micrófono)
    if (this.monitorOthers) {
      const others = this.playItems().filter((i) => i.id !== target.id && i.gain > 0);
      const end = Math.max(0, ...others.map((i) => i.wave.length));
      if (others.length && end > this.recA) {
        this.playing = false;
        await this.player.play(others, this.recA, end);
      }
    }
  }
  /** Lo grabado en esta toma, sin el prefijo y sin la latencia. */
  private takeSamples() {
    const lat = Math.round((this.latencyMs / 1000) * this.sr);
    return this.live ? this.live.samples().slice(this.recA + lat) : new Float32Array(0);
  }
  /** Sustituye (con selección) o sobrescribe (sin selección) la toma sobre la pista. */
  private applyTake(base: Float32Array, take: Float32Array) {
    if (this.recReplace) {
      const b = Math.min(this.recB, base.length);
      const a = Math.min(this.recA, base.length);
      return dsp.insert(base, a, take, Math.max(a, b));
    }
    const out = new Float32Array(Math.max(base.length, this.recA + take.length));
    out.set(base);
    out.set(take, this.recA);
    return out;
  }
  private stopRecord() {
    this.rec.capture(false);
    this.player.stop(false);
    const live = this.live;
    const take = this.takeSamples();
    const id = this.recTrack;
    const base = this.clips.find((c) => c.id === id)?.wave.samples() ?? new Float32Array(0);
    const result = live && take.length ? this.applyTake(base, take) : null;
    this.live = null;
    this.status = "idle";
    this.playing = false;
    if (result) {
      this.withWave("Grabar", result, null, this.recA + take.length, id);
      this.fitToken++;
      this.emit();
    } else this.emit();
  }

  // ---- reproducir ----
  private playItems(): PlayItem[] {
    return this.clips.filter((c) => c.wave.length > 0).map((c) => ({ id: c.id, wave: c.wave, gain: this.gainOf(c.id) }));
  }
  async togglePlay() {
    if (this.status !== "idle") return;
    if (this.playing) return this.stopPlay();
    const len = this.length;
    if (!len) return;
    let [a, b] = this.sel ? [this.sel.a, this.sel.b] : [this.cursor, len];
    if (b - a < 1) [a, b] = [0, len];
    this.playing = true;
    this.emit();
    await this.player.play(this.playItems(), a, b, this.loop && !!this.sel);
  }
  stopPlay() {
    if (this.playing) {
      this.player.stop(false);
      this.playing = false;
      this.emit();
    }
  }
  setLoop(on: boolean) {
    this.loop = on;
    this.emit();
  }
  stopAll() {
    if (this.status !== "idle") void this.toggleRecord();
    else if (this.playing) this.stopPlay();
    else if (this.sel) this.setCursor(this.sel.a);
  }
}

export const editor = new Editor();

export function useEditor() {
  useSyncExternalStore(editor.subscribe, editor.getVersion);
  return editor;
}
