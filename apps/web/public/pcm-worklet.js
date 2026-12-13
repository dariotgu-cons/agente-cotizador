// AudioWorklet: acumula muestras float32 del micrófono (a la tasa nativa) y las envía
// al hilo principal en bloques de ~64 ms. El remuestreo a 16 kHz y la conversión a PCM16
// ocurren en src/audio/pcm.ts.
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(1024);
    this.filled = 0;
    // "flush": entrega el bloque a medias (al soltar "presionar para hablar", RN-03.20)
    this.port.onmessage = () => {
      if (this.filled > 0) {
        const out = this.buffer.slice(0, this.filled);
        this.port.postMessage(out.buffer, [out.buffer]);
        this.filled = 0;
      }
      this.port.postMessage("flushed");
    };
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let offset = 0;
    while (offset < channel.length) {
      const n = Math.min(channel.length - offset, this.buffer.length - this.filled);
      this.buffer.set(channel.subarray(offset, offset + n), this.filled);
      this.filled += n;
      offset += n;
      if (this.filled === this.buffer.length) {
        const out = this.buffer.slice();
        this.port.postMessage(out.buffer, [out.buffer]);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm-capture", PcmCaptureProcessor);
