/**
 * Compuerta de eco por software para la variante `compuerta` (RN-03.8). Sin la cancelación de eco del
 * navegador, el micrófono oye a Paula; mientras ella suena solo se deja pasar lo que supera claramente
 * ese eco. Fuera de eso el audio pasa tal cual. Niveles en RMS 0..1.
 */
const REF_SILENCE = 0.005; // por debajo, Paula no está sonando
const REF_WINDOW_MS = 400; // cubre la demora entre lo que sale y lo que vuelve por el micrófono
const FLOOR = 0.03; // mínimo para contar como voz encima de Paula
const MARGIN = 2; // cuántas veces el eco esperado debe superar la voz
const ATTACK_MS = 80; // un golpe más corto no abre
const HOLD_MS = 600; // pausas entre palabras
const COUPLING_START = 0.5; // eco/salida supuesto al empezar; se ajusta solo
const COUPLING_DECAY_PER_MS = 0.99975; // cae a la mitad en unos 3 s

function rms(x: Float32Array): number {
  let sum = 0;
  for (const v of x) sum += v * v;
  return x.length ? Math.sqrt(sum / x.length) : 0;
}

export class EchoGate {
  private now = 0;
  private refs: { at: number; level: number }[] = [];
  private coupling = COUPLING_START;
  private held: Float32Array[] = []; // posible arranque de voz, aún sin decidir
  private loudMs = 0;
  private openMs = 0;

  /**
   * @param ref nivel de lo que Paula está sacando ahora; `null` si no hay que filtrar.
   * @returns bloques por enviar, en orden: la voz tal cual y el resto como silencio.
   */
  process(chunk: Float32Array, ms: number, ref: number | null): Float32Array[] {
    this.now += ms;
    if (ref === null) {
      this.refs = [];
      return this.pass(chunk);
    }
    this.refs = this.refs.filter((r) => this.now - r.at < REF_WINDOW_MS);
    this.refs.push({ at: this.now, level: ref });
    const speaking = Math.max(...this.refs.map((r) => r.level));
    if (speaking < REF_SILENCE) return this.pass(chunk);

    const level = rms(chunk);
    if (this.openMs > 0) {
      this.openMs = level >= FLOOR ? HOLD_MS : this.openMs - ms;
      return [chunk];
    }
    this.coupling *= COUPLING_DECAY_PER_MS ** ms;
    if (level >= Math.max(FLOOR, this.coupling * speaking * MARGIN)) {
      this.held.push(chunk);
      this.loudMs += ms;
      if (this.loudMs < ATTACK_MS) return [];
      this.openMs = HOLD_MS;
      this.loudMs = 0;
      return this.held.splice(0);
    }
    this.coupling = Math.min(1, Math.max(this.coupling, level / speaking));
    this.loudMs = 0;
    return [...this.held.splice(0), chunk].map((c) => new Float32Array(c.length));
  }

  private pass(chunk: Float32Array): Float32Array[] {
    this.openMs = 0;
    this.loudMs = 0;
    return [...this.held.splice(0), chunk];
  }
}
