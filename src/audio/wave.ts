/** Onda mono con caché de picos (mín/máx por bloque) para dibujarla rápido. */
export const BLOCK = 256;

let nextId = 1;

export class Wave {
  id = nextId++;
  data: Float32Array;
  length: number;
  peaks: Float32Array;

  constructor(
    public sr: number,
    data?: Float32Array,
  ) {
    this.data = data ?? new Float32Array(sr * 30);
    this.length = data ? data.length : 0;
    this.peaks = new Float32Array(Math.ceil(this.data.length / BLOCK) * 2 + 2);
    this.updatePeaks(0);
  }

  static from(samples: Float32Array, sr: number) {
    return new Wave(sr, samples);
  }

  get seconds() {
    return this.length / this.sr;
  }

  samples() {
    return this.data.subarray(0, this.length);
  }

  /** Añade muestras (crece si hace falta). Solo para la onda "en vivo" mientras se graba. */
  append(chunk: Float32Array) {
    const need = this.length + chunk.length;
    if (need > this.data.length) {
      const bigger = new Float32Array(Math.max(need, this.data.length * 2));
      bigger.set(this.data.subarray(0, this.length));
      this.data = bigger;
      const p = new Float32Array(Math.ceil(bigger.length / BLOCK) * 2 + 2);
      p.set(this.peaks);
      this.peaks = p;
    }
    const from = this.length;
    this.data.set(chunk, from);
    this.length = need;
    this.updatePeaks(from);
  }

  private updatePeaks(from: number) {
    const first = Math.floor(from / BLOCK);
    const last = Math.ceil(this.length / BLOCK);
    for (let b = first; b < last; b++) {
      const s = b * BLOCK;
      const e = Math.min(s + BLOCK, this.length);
      let mn = 1,
        mx = -1;
      for (let i = s; i < e; i++) {
        const v = this.data[i];
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
      this.peaks[b * 2] = mn;
      this.peaks[b * 2 + 1] = mx;
    }
  }
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => (g > 1e-6 ? 20 * Math.log10(g) : -120);

export function peakOf(s: Float32Array, a = 0, b = s.length) {
  let p = 0;
  for (let i = a; i < b; i++) {
    const v = Math.abs(s[i]);
    if (v > p) p = v;
  }
  return p;
}

export function formatTime(seconds: number, decimals = 2) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const whole = Math.floor(rest);
  const frac = Math.floor((rest - whole) * Math.pow(10, decimals));
  return `${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(frac).padStart(decimals, "0")}`;
}
