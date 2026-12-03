/** Diálogos y ficheros: nativos en la app de escritorio, con respaldo para el navegador. */
export const isTauri = "__TAURI_INTERNALS__" in window;

type Filter = { name: string; extensions: string[] };

export const baseName = (path: string) => (path.split(/[\\/]/).pop() ?? path).replace(/\.[^.]+$/, "");

/** Pide dónde guardar (si no se da `path`) y escribe. Devuelve la ruta, o null si se canceló. */
export async function saveBytes(bytes: Uint8Array, defaultName: string, filters: Filter[], path?: string | null) {
  if (isTauri) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const target = path ?? (await save({ defaultPath: defaultName, filters }));
    if (!target) return null;
    await writeFile(target, bytes);
    return target;
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return defaultName;
}

/** Abre un fichero con el diálogo nativo. En el navegador devuelve null (allí se usa el input). */
export async function pickFile(filters: Filter[]) {
  if (!isTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const path = await open({ multiple: false, filters });
  if (!path || Array.isArray(path)) return null;
  const bytes = await readFile(path);
  return { path, file: new File([bytes as BlobPart], path.split(/[\\/]/).pop() ?? "audio") };
}
