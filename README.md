<div align="center">

# 🎙️ Narra

**Graba la voz de tus vídeos sin volver a empezar cada vez que te equivocas.**

Grabadora y editor de locuciones para Windows: teleprompter, regrabación por tramos, limpieza de voz y exportación a MP3/WAV.

[![Descargar](https://img.shields.io/badge/⬇_Descargar_para_Windows-cba6f7?style=for-the-badge)](https://github.com/jhonadanil/narra/releases/latest)

[![Versión](https://img.shields.io/github/v/release/jhonadanil/narra?label=versión)](https://github.com/jhonadanil/narra/releases/latest)
[![Licencia MIT](https://img.shields.io/github/license/jhonadanil/narra?label=licencia)](LICENSE)
![Windows 10 y 11](https://img.shields.io/badge/Windows-10_|_11-89b4fa)

![Narra con una pista de voz, otra de música y el guion al lado](docs/captura.png)

</div>

## ¿Te suena?

Estás grabando, te trabas en la última frase y repites todo. Con Narra **seleccionas solo esa frase, pulsas `R` y la vuelves a decir**.

🎬 La voz de [este Short](https://youtube.com/shorts/S7vsGdgT6Ug) la grabé con Narra.

## En 3 pasos

1. **Pega tu guion.** El teleprompter avanza solo mientras grabas.
2. **Graba y corrige.** Si fallas, regraba únicamente ese tramo.
3. **Limpia y exporta.** Quita retumbos, suaviza la voz, acorta silencios y guarda en MP3 o WAV.

## Qué incluye

| | |
|---|---|
| 🎤 **Grabación** | Audio crudo desde cualquier micrófono, cuenta atrás y medidor con la zona buena para voz (−18 a −6 dB) |
| ✂️ **Edición** | Regrabar un tramo, mover y recortar trozos, historial de hasta 100 pasos |
| 🎚️ **Efectos** | Quitar retumbos, compresor de voz, normalizar, acortar silencios, ganancia y fundidos |
| 🎵 **Multipista** | Pon música de fondo; cada pista con volumen, mute y solo |
| 📜 **Teleprompter** | Con tamaño de letra y velocidad ajustables |
| 📹 **Vídeo** | Cámara en horizontal (1920×1080) o vertical (1080×1920), con modo espejo, guardado en MP4 |
| 💾 **A salvo** | Autoguardado cada 30 s, también mientras grabas |
| 📤 **Exportar** | MP3 (96–320 kbps) o WAV de 16 bits |

## Instalar

1. Descarga `Narra_x.y.z_x64-setup.exe` desde **[Releases](https://github.com/jhonadanil/narra/releases/latest)**.
2. Ejecútalo. Como el instalador no está firmado, Windows puede mostrar «Windows protegió su PC»: pulsa **Más información → Ejecutar de todas formas**.
3. Abre **Narra** desde el menú Inicio y permite el micrófono (y la cámara, si grabas vídeo).

<details>
<summary><b>⌨️ Atajos de teclado</b></summary>

| Tecla | Acción |
|---|---|
| Espacio | Reproducir / pausar |
| R | Grabar / parar |
| Esc | Parar |
| Supr | Borrar selección |
| Ctrl+Z / Ctrl+Shift+Z | Deshacer / rehacer |
| Ctrl+X / C / V | Cortar / copiar / pegar |
| Ctrl+S / Ctrl+Shift+S | Guardar / Guardar como |
| Ctrl+O | Abrir proyecto o audio |
| Ctrl+A | Seleccionar todo |
| Alt+←/→ | Empujar el trozo seleccionado 10 ms (con Shift, 100 ms) |
| + / − | Acercar / alejar |

</details>

<details>
<summary><b>⚠️ Limitaciones</b></summary>

- La edición es destructiva (con historial): no hay clips que se estiren por los bordes como en un editor de vídeo.
- El vídeo va aparte del editor de audio: no se mezcla con las pistas ni entra en el proyecto `.narra`.
- En vertical se recorta el centro de la imagen de la cámara y se amplía a 1080×1920.
- Audio mono. El MP3 admite hasta 48 kHz (si el proyecto es de más, se remuestrea al exportar).

</details>

<details>
<summary><b>🛠️ Desarrollo</b></summary>

Hecho con Tauri 2, React 19, Tailwind v4, Web Audio + AudioWorklet y [lamejs](https://github.com/breezystack/lamejs).

Necesita [Node](https://nodejs.org), [pnpm](https://pnpm.io) y [Rust](https://rustup.rs) (WebView2 ya viene en Windows 11).

```
pnpm install
pnpm tauri dev      # app de escritorio en desarrollo
pnpm dev            # solo la interfaz, en el navegador (http://localhost:1430)
pnpm tauri build    # instalador NSIS en src-tauri/target/release/bundle/nsis
```

</details>

## Apoya el proyecto

Si Narra te sirve, **[dale una ⭐](https://github.com/jhonadanil/narra)**: ayuda a que otras personas lo encuentren. ¿Un fallo o una idea? [Abre un issue](https://github.com/jhonadanil/narra/issues).

---

**In English:** Narra is a free, open-source voice-over recorder and editor for Windows, with teleprompter, punch-in re-recording, voice cleanup and MP3/WAV export. The interface is in Spanish.

[MIT](LICENSE) · Hecho por [@jhonadanil](https://github.com/jhonadanil)
