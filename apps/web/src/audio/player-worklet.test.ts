// Reproductor continuo (RN-03.8): se prueba el worklet que se publica, con los globales de AudioWorklet simulados.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CODE = readFileSync(new URL("../../public/player-worklet.js", import.meta.url), "utf8");

type Msg = { type: string; seq: number; cortes?: number };

function crear(rate: number) {
  const salidas: Msg[] = [];
  const port = { onmessage: null as null | ((e: { data: unknown }) => void), postMessage: (m: Msg) => salidas.push(m) };
  class Base {
    port = port;
  }
  let Proc!: new () => { process(i: unknown, o: Float32Array[][]): boolean };
  new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", CODE)(
    Base,
    (_n: string, c: typeof Proc) => (Proc = c),
    rate,
  );
  const proc = new Proc();
  let seq = 0;
  const out: number[] = [];
  return {
    out,
    salidas,
    push(samples: Float32Array) {
      port.onmessage!({ data: { type: "audio", samples, seq: ++seq } });
    },
    flush() {
      port.onmessage!({ data: { type: "flush", seq } });
    },
    /** Procesa bloques de 128 muestras durante `ms`. */
    correr(ms: number) {
      for (let n = Math.ceil((ms * rate) / 1000 / 128); n > 0; n--) {
        const block = new Float32Array(128);
        proc.process([], [[block]]);
        out.push(...block);
      }
    },
  };
}

const seno = (n: number, desde = 0) =>
  Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * (i + desde)) / 24000));

/** Parte de la salida entre la primera y la última muestra audible. */
const audible = (x: number[]) => {
  const a = x.findIndex((v) => Math.abs(v) > 0.01);
  const b = x.length - [...x].reverse().findIndex((v) => Math.abs(v) > 0.01);
  return x.slice(a, b);
};

const frecuencia = (x: number[], rate: number) => {
  let cruces = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1]! < 0 && x[i]! >= 0) cruces++;
  return (cruces * rate) / x.length;
};

describe("pcm-player (RN-03.8)", () => {
  for (const rate of [96000, 48000, 44100, 16000]) {
    it(`conserva tono, duración y nivel a ${rate} Hz`, () => {
      const p = crear(rate);
      p.push(seno(24000));
      p.correr(1500);
      const x = audible(p.out);
      expect(x.length / rate).toBeCloseTo(1, 1);
      expect(frecuencia(x, rate)).toBeGreaterThan(436);
      expect(frecuencia(x, rate)).toBeLessThan(444);
      expect(Math.max(...x.map(Math.abs))).toBeCloseTo(0.5, 1);
    });
  }

  it("une fragmentos de cualquier tamaño sin costuras", () => {
    const entero = crear(44100);
    entero.push(seno(24000));
    entero.correr(1500);
    const partido = crear(44100);
    let desde = 0;
    for (const n of [1, 4801, 3839, 7000, 3, 8356]) {
      partido.push(seno(n, desde));
      desde += n;
      partido.correr(40); // llegan antes de que se agoten
    }
    partido.correr(1500);
    const a = audible(entero.out);
    const b = audible(partido.out);
    expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(1);
    for (let i = 0; i < Math.min(a.length, b.length); i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(1e-4);
  });

  it("con la cadencia real de Gemini (más rápido que el tiempo real) no hay huecos", () => {
    const p = crear(48000);
    // turno medido: 2 bytes, luego ráfagas; 25 a 250 ms entre fragmentos
    let desde = 0;
    for (const [n, espera] of [[1, 80], [6720, 50], [3840, 40], [3840, 250], [15360, 150], [15360, 0]] as const) {
      p.push(seno(n, desde));
      desde += n;
      p.correr(espera);
    }
    p.correr(3000);
    expect(audible(p.out).length / 48000).toBeCloseTo(desde / 24000, 2);
    expect(p.salidas.at(-1)).toMatchObject({ type: "idle", seq: 6, cortes: 0 });
  });

  it("si la red se atrasa a mitad de frase cuenta el corte y agranda el colchón", () => {
    const p = crear(48000);
    p.push(seno(4800));
    p.correr(600); // se agota
    p.push(seno(4800, 4800));
    p.correr(100); // con 200 ms de audio en cola no alcanza el colchón nuevo (300 ms) ni su espera
    const antes = p.out.length;
    p.correr(600);
    expect(p.salidas.at(-1)).toMatchObject({ type: "idle", cortes: 1 });
    expect(p.out.slice(antes).some((v) => Math.abs(v) > 0.1)).toBe(true);
  });

  it("un silencio largo entre turnos no cuenta como corte", () => {
    const p = crear(48000);
    p.push(seno(4800));
    p.correr(3000);
    p.push(seno(4800));
    p.correr(1000);
    expect(p.salidas.at(-1)).toMatchObject({ type: "idle", seq: 2, cortes: 0 });
  });

  it("flush corta en el bloque siguiente (CA-03.2)", () => {
    const p = crear(48000);
    p.push(seno(48000));
    p.correr(500);
    p.flush();
    const antes = p.out.length;
    p.correr(500);
    expect(p.out.slice(antes).every((v) => v === 0)).toBe(true);
  });

  it("un fragmento de 2 bytes suelto no deja al reproductor marcado como sonando", () => {
    const p = crear(48000);
    p.push(new Float32Array(1));
    p.correr(1000);
    expect(p.salidas.at(-1)).toMatchObject({ type: "idle", seq: 1 });
  });
});
