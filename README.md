# Narra

Grabadora y editor de **locuciones para vídeos**, para Windows. Graba tu voz, límpiala, ponle música de fondo y exporta a MP3 o WAV. También graba vídeo con la cámara. Con la misma identidad visual que Riff Studio (Catppuccin, acento malva).

![Narra](docs/captura.png)

## Descargar

1. Entra en **[Releases](https://github.com/jhonadanil/narra/releases/latest)** y descarga `Narra_x.y.z_x64-setup.exe`.
2. Ejecútalo. Windows puede mostrar el aviso «Windows protegió su PC» porque el instalador no está firmado: pulsa **Más información → Ejecutar de todas formas**.
3. Abre **Narra** desde el menú Inicio. La primera vez que grabes, Windows te pedirá permiso para usar el micrófono (y la cámara, si grabas vídeo).

## Qué hace
- **Grabar** desde cualquier micrófono, sin reducción de ruido ni control automático de ganancia (audio crudo), con cuenta atrás y un medidor con la zona buena para voz (−18 a −6 dB).
- **Regrabar un tramo**: selecciona la frase que falló y pulsa R; la sustituye.
- **Teleprompter**: pega tu guion y avanza solo mientras grabas.
- **Vídeo con la cámara** en horizontal (1920×1080) o vertical (1080×1920), con cuenta atrás, el guion sobre la imagen (no sale en el vídeo) y repaso antes de guardar en MP4.
- **Varias pistas** con nombre, volumen, mute y solo. Oyes las demás mientras grabas (con compensación de latencia).
- **Mover y recortar trozos**: arrastra la selección para moverla (también a otra pista), arrastra sus bordes para ajustarla, Alt+←/→ la empuja 10 ms (Shift: 100 ms).
- **Efectos**: quitar retumbos, compresor de voz, normalizar, acortar silencios, ganancia y fundidos.
- **Historial** de hasta 100 pasos con nombre: haz clic en cualquiera para volver a ese punto.
- **Guardar** proyectos `.narra` (todas las pistas sin pérdida, más el guion) con Ctrl+S.
- **Autoguardado** cada 30 s, también mientras grabas: si Narra se cierra mal, te ofrece recuperar la sesión.
- **Exportar** a **MP3** (96–320 kbps) o **WAV** de 16 bits, siempre como mezcla de las pistas.

## Atajos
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
| Alt+←/→ | Empujar el trozo seleccionado |
| + / − | Acercar / alejar |

## Limitaciones
- La edición es destructiva (con historial): no hay clips que se estiren por los bordes como en un editor de vídeo.
- El vídeo va aparte del editor de audio: no se mezcla con las pistas ni entra en el proyecto `.narra`.
- En vertical se recorta el centro de la imagen de la cámara y se amplía a 1080×1920.
- Audio mono. El MP3 admite hasta 48 kHz (si el proyecto es de más, se remuestrea al exportar).

## Desarrollo
Necesita [Node](https://nodejs.org), [pnpm](https://pnpm.io) y [Rust](https://rustup.rs) (WebView2 ya viene en Windows 11).

```
pnpm install
pnpm tauri dev      # app de escritorio en desarrollo
pnpm dev            # solo la interfaz, en el navegador (http://localhost:1430)
pnpm tauri build    # instalador NSIS en src-tauri/target/release/bundle/nsis
```

Stack: Tauri 2, React 19, Tailwind v4, Web Audio + AudioWorklet y [lamejs](https://github.com/breezystack/lamejs) para el MP3.

## Licencia
[MIT](LICENSE)
