import type { Wave } from "./wave";

export type PlayItem = { id: number; wave: Wave; gain: number };

/** Reproduce varias pistas a la vez (una fuente y una ganancia por pista). */
export class Player {
  private ctx = new AudioContext();
  private nodes: { id: number; src: AudioBufferSourceNode; gain: GainNode }[] = [];
  private t0 = 0;
  private from = 0;
  private to = 0;
  private sr = 48000;
  private loop = false;
  onEnd: () => void = () => {};

  get playing() {
    return this.nodes.length > 0;
  }

  async play(items: PlayItem[], from: number, to: number, loop = false) {
    this.stop(false);
    const n = to - from;
    if (n <= 0 || !items.length) return;
    await this.ctx.resume();
    const sr = items[0].wave.sr;
    const nodes: Player["nodes"] = [];
    for (const it of items) {
      const buf = this.ctx.createBuffer(1, n, sr);
      const a = Math.min(from, it.wave.length);
      const b = Math.min(to, it.wave.length);
      if (b > a) buf.copyToChannel(it.wave.data.slice(a, b) as Float32Array<ArrayBuffer>, 0);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = loop;
      const gain = this.ctx.createGain();
      gain.gain.value = it.gain;
      src.connect(gain).connect(this.ctx.destination);
      nodes.push({ id: it.id, src, gain });
    }
    const first = nodes[0].src;
    first.onended = () => {
      if (this.nodes[0]?.src === first) {
        this.nodes = [];
        this.onEnd();
      }
    };
    this.from = from;
    this.to = to;
    this.sr = sr;
    this.loop = loop;
    this.nodes = nodes;
    const when = this.ctx.currentTime + 0.03; // todas arrancan en el mismo instante
    this.t0 = when;
    nodes.forEach((x) => x.src.start(when));
  }

  /** Cambia el volumen de una pista mientras suena (mute, solo, fader). */
  setGain(id: number, g: number) {
    const n = this.nodes.find((x) => x.id === id);
    if (n) n.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.015);
  }

  /** Muestra que está sonando ahora (o null si está parado). */
  position() {
    if (!this.nodes.length) return null;
    const n = this.to - this.from;
    let p = Math.max(0, (this.ctx.currentTime - this.t0) * this.sr);
    if (this.loop) p %= n;
    return this.from + Math.min(p, n);
  }

  stop(notify = true) {
    const nodes = this.nodes;
    this.nodes = [];
    for (const x of nodes) {
      x.src.onended = null;
      try {
        x.src.stop();
      } catch {
        /* ya parado */
      }
    }
    if (nodes.length && notify) this.onEnd();
  }
}
