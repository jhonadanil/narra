/** Captura del micrófono con AudioWorklet (sin compresión, sin procesado del navegador). */

const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor(){ super(); this.on=false; this.port.onmessage=(e)=>{ this.on=e.data; }; }
  process(inputs){
    const ch = inputs[0] && inputs[0][0];
    if (this.on && ch) this.port.postMessage(ch.slice());
    return true;
  }
}
registerProcessor('cap', Cap);
`;

export class Recorder {
  ctx?: AudioContext;
  stream?: MediaStream;
  analyser?: AnalyserNode;
  gainNode?: GainNode;
  node?: AudioWorkletNode;
  onChunk: (c: Float32Array) => void = () => {};
  private buf = new Float32Array(2048);

  get sampleRate() {
    return this.ctx?.sampleRate ?? 48000;
  }
  get isOpen() {
    return !!this.stream;
  }

  async open(deviceId?: string, gain = 1, sampleRate?: number) {
    this.close();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.ctx = new AudioContext({ latencyHint: "interactive", sampleRate });
    await this.ctx.resume();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = gain;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.node = new AudioWorkletNode(this.ctx, "cap");
    this.node.port.onmessage = (e) => this.onChunk(e.data as Float32Array);
    src.connect(this.gainNode);
    this.gainNode.connect(this.analyser);
    this.gainNode.connect(this.node); // el worklet no se conecta a la salida: no hay eco
    return this.stream.getAudioTracks()[0].getSettings().deviceId;
  }

  setGain(g: number) {
    if (this.gainNode) this.gainNode.gain.value = g;
  }

  /** El mismo sonido que se está grabando (micrófono y ganancia elegidos), para ponérselo al vídeo. */
  tap() {
    const gain = this.gainNode!;
    const out = this.ctx!.createMediaStreamDestination();
    // Solo el primer canal y en mono, como el editor: hay micrófonos «estéreo» con la voz en un único lado.
    out.channelCount = 1;
    const first = this.ctx!.createChannelSplitter(2);
    gain.connect(first);
    first.connect(out, 0);
    return {
      track: out.stream.getAudioTracks()[0],
      release: () => {
        out.stream.getTracks().forEach((t) => t.stop());
        if (this.gainNode === gain) gain.disconnect(first);
      },
    };
  }

  capture(on: boolean) {
    this.node?.port.postMessage(on);
  }

  /** Pico actual de la señal (0..1) para el medidor. */
  level() {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.buf as Float32Array<ArrayBuffer>);
    let p = 0;
    for (let i = 0; i < this.buf.length; i++) p = Math.max(p, Math.abs(this.buf[i]));
    return p;
  }

  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = this.ctx = this.analyser = this.node = this.gainNode = undefined;
  }
}
