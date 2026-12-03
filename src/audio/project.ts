/**
 * Proyecto .narra: "NARR" + u32 con el tamaño de la cabecera + cabecera JSON + audio float32 de cada pista (sin pérdida).
 * v1 tenía una sola pista; v2 admite varias, con volumen/mute/solo, el guion y el nombre.
 */
export type ProjectTrack = { name: string; vol: number; mute: boolean; solo: boolean; samples: Float32Array };
export type Project = {
  sr: number;
  script: string;
  name: string;
  filePath: string | null;
  savedAt: number;
  tracks: ProjectTrack[];
};

type HeaderV2 = {
  v: 2;
  sr: number;
  script: string;
  name: string;
  filePath: string | null;
  savedAt: number;
  tracks: { name: string; vol: number; mute: boolean; solo: boolean; length: number }[];
};
type HeaderV1 = { v: 1; sr: number; length: number; script: string };

export function encodeProject(p: Project) {
  const header: HeaderV2 = {
    v: 2,
    sr: p.sr,
    script: p.script,
    name: p.name,
    filePath: p.filePath,
    savedAt: p.savedAt,
    tracks: p.tracks.map((t) => ({ name: t.name, vol: t.vol, mute: t.mute, solo: t.solo, length: t.samples.length })),
  };
  const head = new TextEncoder().encode(JSON.stringify(header));
  const total = p.tracks.reduce((n, t) => n + t.samples.length * 4, 0);
  const out = new Uint8Array(8 + head.length + total);
  out.set([0x4e, 0x41, 0x52, 0x52]);
  new DataView(out.buffer).setUint32(4, head.length, true);
  out.set(head, 8);
  let o = 8 + head.length;
  for (const t of p.tracks) {
    out.set(new Uint8Array(t.samples.buffer, t.samples.byteOffset, t.samples.length * 4), o);
    o += t.samples.length * 4;
  }
  return out;
}

export function decodeProject(bytes: Uint8Array): Project {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8 || dv.getUint32(0, false) !== 0x4e415252) throw new Error("No es un proyecto de Narra");
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl))) as HeaderV1 | HeaderV2;
  let o = bytes.byteOffset + 8 + hl;
  const read = (len: number) => {
    const end = o + len * 4;
    if (end > bytes.byteOffset + bytes.byteLength) throw new Error("El archivo está incompleto");
    const s = new Float32Array(bytes.buffer.slice(o, end));
    o = end;
    return s;
  };
  if (head.v === 1) {
    return {
      sr: head.sr,
      script: head.script ?? "",
      name: "",
      filePath: null,
      savedAt: 0,
      tracks: [{ name: "Pista 1", vol: 1, mute: false, solo: false, samples: read(head.length) }],
    };
  }
  return {
    sr: head.sr,
    script: head.script ?? "",
    name: head.name ?? "",
    filePath: head.filePath ?? null,
    savedAt: head.savedAt ?? 0,
    tracks: head.tracks.map((t) => ({ name: t.name, vol: t.vol, mute: t.mute, solo: t.solo, samples: read(t.length) })),
  };
}
