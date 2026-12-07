/** Captura de cámara + micrófono, recortada a horizontal (16:9) o vertical (9:16). */

export type Orient = "h" | "v";

export const SIZE: Record<Orient, { w: number; h: number }> = {
  h: { w: 1920, h: 1080 },
  v: { w: 1080, h: 1920 },
};

/** Para que App sepa si debe ceder el teclado o avisar antes de cerrar. */
export const videoState = { open: false, unsaved: false };

const FPS = 30;
const TYPES = [
  "video/mp4;codecs=avc1.64002A,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm",
];

export type Capture = {
  /** Empieza a grabar. La función devuelta para y entrega el vídeo. */
  record: () => () => Promise<Blob>;
  close: () => void;
};

export async function openCapture(
  canvas: HTMLCanvasElement,
  opts: { orient: Orient; cameraId: string; micId: string; gain: number; onLost: () => void },
): Promise<Capture> {
  const { w, h } = SIZE[opts.orient];
  // En vertical se recorta el centro de la imagen: se pide más resolución para perder menos.
  const wide = opts.orient === "v" ? 3840 : 1920;
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      deviceId: opts.cameraId ? { ideal: opts.cameraId } : undefined,
      width: { ideal: wide },
      height: { ideal: (wide * 9) / 16 },
      frameRate: { ideal: FPS },
    },
    audio: {
      deviceId: opts.micId ? { ideal: opts.micId } : undefined,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());

  const video = document.createElement("video");
  video.muted = true;
  video.srcObject = stream;
  const audio = new AudioContext();
  try {
    await video.play();
    await audio.resume();
  } catch (err) {
    stopTracks();
    void audio.close();
    throw err;
  }

  const gain = audio.createGain();
  gain.gain.value = opts.gain;
  const out = audio.createMediaStreamDestination();
  audio.createMediaStreamSource(stream).connect(gain).connect(out);

  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  const draw = () => {
    const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    if (dw && dh) g.drawImage(video, (w - dw) / 2, (h - dh) / 2, dw, dh);
  };
  // El reloj va en un worker: los temporizadores de la página se frenan si la ventana queda tapada.
  const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${1000 / FPS})`], { type: "text/javascript" }));
  const clock = new Worker(url);
  URL.revokeObjectURL(url);
  clock.onmessage = draw;

  stream.getTracks().forEach((t) => (t.onended = opts.onLost));

  return {
    record() {
      draw();
      const picture = canvas.captureStream(FPS);
      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(new MediaStream([...picture.getTracks(), ...out.stream.getTracks()]), {
        mimeType,
        videoBitsPerSecond: 10_000_000,
        audioBitsPerSecond: 192_000,
      });
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      const done = new Promise<Blob>((res) => {
        rec.onstop = () => {
          picture.getTracks().forEach((t) => t.stop());
          res(new Blob(chunks, { type: rec.mimeType }));
        };
      });
      rec.start(1000);
      return () => {
        if (rec.state !== "inactive") rec.stop();
        return done;
      };
    },
    close() {
      clock.terminate();
      stopTracks();
      video.srcObject = null;
      void audio.close();
    },
  };
}
