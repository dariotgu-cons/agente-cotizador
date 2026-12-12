// AudioWorklet de reproducción (RN-03.8): una sola cola continua de PCM a 24 kHz, remuestreada
// a la tasa real del dispositivo sin reiniciar el filtro entre fragmentos.
const IN_RATE = 24000;
const HALF = 8; // 16 coeficientes por muestra
const PHASES = 256;
const PREBUFFER_S = 0.15; // colchón contra jitter de red
const PREBUFFER_STEP_S = 0.15; // crece tras cada corte a mitad de frase
const PREBUFFER_MAX_S = 0.45;
const EXTRA_WAIT_S = 0.05; // si no llega más audio, se reproduce lo que haya
const UNDERRUN_WINDOW_S = 1; // audio que llega antes de esto era de la misma frase
const FADE_S = 0.005;

/** Sinc con ventana de Hann; `cutoff` < 1 filtra al bajar de frecuencia. */
function buildTable(cutoff) {
  const table = [];
  for (let p = 0; p <= PHASES; p++) {
    const coefs = new Float32Array(HALF * 2);
    let sum = 0;
    for (let k = 0; k < coefs.length; k++) {
      const x = k - (HALF - 1) - p / PHASES;
      const sinc = x === 0 ? cutoff : Math.sin(Math.PI * cutoff * x) / (Math.PI * x);
      coefs[k] = sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / HALF));
      sum += coefs[k];
    }
    for (let k = 0; k < coefs.length; k++) coefs[k] /= sum;
    table.push(coefs);
  }
  return table;
}

class PcmPlayerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = IN_RATE / sampleRate;
    this.table = buildTable(Math.min(1, sampleRate / IN_RATE));
    this.buf = new Float32Array(IN_RATE * 2);
    this.prebuffer = PREBUFFER_S;
    this.cortes = 0;
    this.seq = 0; // último fragmento recibido
    this.reported = 0; // último confirmado como reproducido
    this.reset();
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === "flush") {
        this.seq = this.reported = m.seq;
        this.reset();
        return;
      }
      if (this.drainedFrames < UNDERRUN_WINDOW_S * sampleRate) {
        this.cortes++;
        this.prebuffer = Math.min(PREBUFFER_MAX_S, this.prebuffer + PREBUFFER_STEP_S);
      }
      this.drainedFrames = Infinity;
      this.seq = m.seq;
      this.append(m.samples);
    };
  }

  reset() {
    this.len = HALF; // historia en silencio para el filtro
    this.buf.fill(0, 0, HALF);
    this.pos = HALF;
    this.playing = false;
    this.waited = 0;
    this.gain = 0;
    this.drainedFrames = Infinity; // cuadros desde que se vació la cola
  }

  append(samples) {
    if (this.len + samples.length > this.buf.length) {
      const from = Math.floor(this.pos) - HALF;
      const keep = this.len - from;
      let size = this.buf.length;
      while (keep + samples.length > size) size *= 2;
      const next = size === this.buf.length ? this.buf : new Float32Array(size);
      if (next === this.buf) next.copyWithin(0, from, this.len);
      else next.set(this.buf.subarray(from, this.len));
      this.buf = next;
      this.len = keep;
      this.pos -= from;
    }
    this.buf.set(samples, this.len);
    this.len += samples.length;
  }

  idle() {
    this.reported = this.seq;
    this.port.postMessage({ type: "idle", seq: this.seq, cortes: this.cortes });
  }

  process(inputs, outputs) {
    const out = outputs[0][0];
    if (!this.playing) {
      if (this.drainedFrames !== Infinity) this.drainedFrames += out.length;
      if (this.seq === this.reported) return true;
      this.waited += out.length;
      const queued = this.len - HALF - this.pos;
      if (queued < this.prebuffer * IN_RATE && this.waited < (this.prebuffer + EXTRA_WAIT_S) * sampleRate) return true;
      this.waited = 0;
      if (queued <= 0) {
        this.idle();
        return true;
      }
      this.playing = true;
      this.gain = 0;
    }
    const fade = FADE_S * sampleRate;
    for (let i = 0; i < out.length; i++) {
      const base = Math.floor(this.pos);
      if (base + HALF >= this.len) {
        this.playing = false;
        this.drainedFrames = 0;
        this.idle();
        break;
      }
      // rampa al arrancar y justo antes de vaciarse, para no chasquear
      const remaining = (this.len - HALF - this.pos) / this.step;
      this.gain = Math.min(1, this.gain + 1 / fade, remaining / fade);
      const coefs = this.table[Math.round((this.pos - base) * PHASES)];
      let v = 0;
      for (let k = 0, j = base - HALF + 1; k < coefs.length; k++, j++) v += coefs[k] * this.buf[j];
      out[i] = v * this.gain;
      this.pos += this.step;
    }
    return true;
  }
}

registerProcessor("pcm-player", PcmPlayerProcessor);
