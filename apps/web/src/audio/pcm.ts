export const CAPTURE_SAMPLE_RATE = 16000;
export const PLAYBACK_SAMPLE_RATE = 24000;

/** Remuestrea float32 promediando ventanas (decimación con filtro simple) o interpolando. */
export function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = i * ratio;
    const end = Math.min(input.length, (i + 1) * ratio);
    if (ratio > 1) {
      let sum = 0;
      let count = 0;
      for (let j = Math.floor(start); j < Math.ceil(end); j++) {
        sum += input[j] ?? 0;
        count++;
      }
      out[i] = count ? sum / count : 0;
    } else {
      const j = Math.floor(start);
      const frac = start - j;
      const a = input[j] ?? 0;
      const b = input[j + 1] ?? a;
      out[i] = a + (b - a) * frac;
    }
  }
  return out;
}

export function floatToPcm16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

export function pcm16ToFloat(input: Int16Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) out[i] = (input[i] ?? 0) / 0x8000;
  return out;
}

/** Float32 a la tasa nativa -> PCM16 mono a 16 kHz listo para enviar. */
export function toCapturePcm16(input: Float32Array, nativeRate: number): Int16Array {
  return floatToPcm16(resample(input, nativeRate, CAPTURE_SAMPLE_RATE));
}
