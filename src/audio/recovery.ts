/** Copia de seguridad de la sesión (autoguardado). No toca el archivo del usuario. */
import { isTauri } from "./files";

const DIR = "recovery";
const FILE = `${DIR}/session.narra`;

export type Recovery = { bytes: Uint8Array };

// ---- navegador: IndexedDB ----
function idb() {
  return new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open("narra", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbRun<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await idb();
  return new Promise<T>((res, rej) => {
    const req = fn(db.transaction("kv", mode).objectStore("kv"));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export async function write(bytes: Uint8Array) {
  if (isTauri) {
    const fs = await import("@tauri-apps/plugin-fs");
    await fs.mkdir(DIR, { baseDir: fs.BaseDirectory.AppData, recursive: true });
    await fs.writeFile(FILE, bytes, { baseDir: fs.BaseDirectory.AppData });
  } else {
    await idbRun("readwrite", (s) => s.put(bytes, "recovery"));
  }
}

export async function read(): Promise<Recovery | null> {
  try {
    if (isTauri) {
      const fs = await import("@tauri-apps/plugin-fs");
      if (!(await fs.exists(FILE, { baseDir: fs.BaseDirectory.AppData }))) return null;
      return { bytes: await fs.readFile(FILE, { baseDir: fs.BaseDirectory.AppData }) };
    }
    const b = await idbRun<Uint8Array | undefined>("readonly", (s) => s.get("recovery"));
    return b ? { bytes: b } : null;
  } catch {
    return null;
  }
}

export async function clear() {
  try {
    if (isTauri) {
      const fs = await import("@tauri-apps/plugin-fs");
      if (await fs.exists(FILE, { baseDir: fs.BaseDirectory.AppData })) await fs.remove(FILE, { baseDir: fs.BaseDirectory.AppData });
    } else await idbRun("readwrite", (s) => s.delete("recovery"));
  } catch {
    /* nada que limpiar */
  }
}
