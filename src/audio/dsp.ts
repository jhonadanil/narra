import { Mp3Encoder } from "@breezystack/lamejs";
import { dbToGain, peakOf } from "./wave";

/** Todas las funciones devuelven un Float32Array nuevo (nunca modifican la entrada). */

export function cut(s: Float32Array, a: number, b: number) {
  const out = new Float32Array(s.length - (b - a));
  out.set(s.subarray(0, a), 0);
  out.set(s.subarray(b), a);
  return out;
}

export function insert(s: Float32Array, at: number, chunk: Float32Array, replaceTo = at) {
  const out = new Float32Array(s.length - (replaceTo - at) + chunk.length);
  out.set(s.subarray(0, at), 0);
  out.set(chunk, at);
  out.set(s.subarray(replaceTo), at + chunk.length);
  return out;
}

export function mapRange(s: Float32Array, a: number, b: number, fn: (v: number, i: number, n: number) => number) {
  const out = new Float32Array(s);
  const n = b - a;
  for (let i = a; i < b; i++) out[i] = fn(s[i], i - a, n);
  return out;
}

export const gain = (s: Float32Array, a: number, b: number, db: number) => {
  const g = dbToGain(db);
  return mapRange(s, a, b, (v) => v * g);
};

export function normalize(s: Float32Array, a: number, b: number, targetDb: number) {
  const p = peakOf(s, a, b);
  if (p < 1e-6) return new Float32Array(s);
  const g = dbToGain(targetDb) / p;
  return mapRange(s, a, b, (v) => v * g);
}

export const fadeIn = (s: Float32Array, a: number, b: number, len: number) =>
  mapRange(s, a, b, (v, i) => (i < len ? v * (i / len) : v));

export const fadeOut = (s: Float32Array, a: number, b: number, len: number) =>
  mapRange(s, a, b, (v, i, n) => (n - i < len ? v * ((n - i) / len) : v));

export const silence = (s: Float32Array, a: number, b: number) => mapRange(s, a, b, () => 0);

/**
 * Quita los silencios largos: los tramos por debajo del umbral que duren más que `minSec`
 * se acortan a `keepSec`. Devuelve también cuántos tramos se tocaron.
 */
export function removeSilences(
  s: Float32Array,
  sr: number,
  thresholdDb: number,
  minSec: number,
  keepSec: number,
) {
  const thr = dbToGain(thresholdDb);
  const win = Math.max(1, Math.floor(sr * 0.01)); // ventanas de 10 ms
  const min = Math.floor(minSec * sr);
  const keep = Math.floor(keepSec * sr);
  const parts: Float32Array[] = [];
  let cursor = 0;
  let runStart = -1;
  let found = 0;
  const flush = (end: number) => {
    if (runStart < 0) return;
    if (end - runStart >= min) {
      found++;
      const half = Math.floor(keep / 2);
      parts.push(s.subarray(cursor, runStart + half));
      cursor = end - half;
    }
    runStart = -1;
  };
  for (let i = 0; i < s.length; i += win) {
    const e = Math.min(i + win, s.length);
    const quiet = peakOf(s, i, e) < thr;
    if (quiet && runStart < 0) runStart = i;
    if (!quiet) flush(i);
  }
  flush(s.length);
  parts.push(s.subarray(cursor));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return { out, found };
}

async function throughGraph(
  s: Float32Array,
  sr: number,
  build: (ctx: OfflineAudioContext, src: AudioBufferSourceNode) => AudioNode,
) {
  const ctx = new OfflineAudioContext(1, s.length, sr);
  const buf = ctx.createBuffer(1, s.length, sr);
  buf.copyToChannel(s as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  build(ctx, src).connect(ctx.destination);
  src.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0).slice();
}

/** Filtro paso alto: quita retumbos y golpes de soplido por debajo de `hz`. */
export function highpass(s: Float32Array, sr: number, hz: number) {
  return throughGraph(s, sr, (ctx, src) => {
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hz;
    f.Q.value = 0.707;
    src.connect(f);
    return f;
  });
}

/** Compresor suave pensado para voz: iguala los niveles entre palabras. */
export function compress(s: Float32Array, sr: number) {
  return throughGraph(s, sr, (ctx, src) => {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = -26;
    c.knee.value = 14;
    c.ratio.value = 3;
    c.attack.value = 0.008;
    c.release.value = 0.22;
    src.connect(c);
    return c;
  });
}

/** WAV PCM de 16 bits, mono. */
export function encodeWav(s: Float32Array, sr: number) {
  const bytes = s.length * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + bytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, bytes, true);
  let o = 44;
  for (let i = 0; i < s.length; i++, o += 2) {
    const x = Math.max(-1, Math.min(1, s[i]));
    v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

/** Decodifica cualquier audio que entienda el navegador y lo pasa a mono. */
export async function decodeToMono(file: File, sampleRate?: number) {
  const ctx = new AudioContext(sampleRate ? { sampleRate } : undefined);
  try {
    const ab = await ctx.decodeAudioData(await file.arrayBuffer());
    const out = new Float32Array(ab.length);
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const ch = ab.getChannelData(c);
      for (let i = 0; i < out.length; i++) out[i] += ch[i] / ab.numberOfChannels;
    }
    return { samples: out, sr: ab.sampleRate };
  } finally {
    void ctx.close();
  }
}

/** Remuestreo lineal (solo se usa si el micrófono y el audio abierto difieren). */
export function resample(s: Float32Array, from: number, to: number) {
  if (from === to) return s;
  const n = Math.round((s.length * to) / from);
  const out = new Float32Array(n);
  const k = from / to;
  for (let i = 0; i < n; i++) {
    const p = i * k;
    const i0 = Math.floor(p);
    const f = p - i0;
    out[i] = s[i0] * (1 - f) + (s[Math.min(i0 + 1, s.length - 1)] ?? 0) * f;
  }
  return out;
}

/** MP3 mono con lamejs. El MP3 solo admite hasta 48 kHz, así que se remuestrea si hace falta. */
export async function encodeMp3(s: Float32Array, sr: number, kbps: number) {
  let samples = s;
  let rate = sr;
  if (rate > 48000) {
    samples = resample(s, rate, 48000);
    rate = 48000;
  }
  const enc = new Mp3Encoder(1, rate, kbps);
  const block = 1152 * 20;
  const pcm = new Int16Array(block);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0, n = 0; i < samples.length; i += block, n++) {
    const end = Math.min(i + block, samples.length);
    for (let j = i; j < end; j++) {
      const x = Math.max(-1, Math.min(1, samples[j]));
      pcm[j - i] = x < 0 ? x * 0x8000 : x * 0x7fff;
    }
    const out = enc.encodeBuffer(pcm.subarray(0, end - i));
    if (out.length) parts.push(new Uint8Array(out));
    if (n % 20 === 19) await new Promise((r) => setTimeout(r)); // deja respirar a la interfaz
  }
  const tail = enc.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  return new Blob(parts, { type: "audio/mpeg" });
}
