import { escalarAHumano } from "@paula/agent";
import { describe, expect, it, vi } from "vitest";
import {
  buildLiveConfig,
  createGeminiLiveBridgeFactory,
  type LiveCallbacks,
  type LiveLink,
  type LiveMessage,
} from "./gemini-live.js";
import type { ServerMessage } from "./protocol.js";

class FakeLink implements LiveLink {
  audio: string[] = [];
  texts: string[] = [];
  responses: unknown[] = [];
  closed = false;
  sendAudio(d: string) {
    this.audio.push(d);
  }
  sendText(t: string) {
    this.texts.push(t);
  }
  sendToolResponse(r: unknown[]) {
    this.responses.push(...r);
  }
  close() {
    this.closed = true;
  }
}

function setup(
  over: {
    ejecutar?: (n: string, a: unknown) => Promise<unknown>;
    connectFails?: number;
    limits?: { silencio_seg: number; duracion_max_min: number };
  } = {},
) {
  const links: { link: FakeLink; cb: LiveCallbacks; handle: string | null }[] = [];
  let fails = over.connectFails ?? 0;
  const sent: ServerMessage[] = [];
  const saved: { rol: string; contenido?: string; tool?: string; datos?: unknown }[] = [];
  const factory = createGeminiLiveBridgeFactory({
    connect: async (handle, cb) => {
      if (links.length > 0 && fails > 0) {
        fails--;
        throw new Error("fallo");
      }
      const link = new FakeLink();
      links.push({ link, cb, handle });
      return link;
    },
    createDeps: async ({ solicitarCorreo }) => ({
      ejecutar:
        over.ejecutar ??
        (async (name) => {
          if (name === "pedir_correo") return { correo: await solicitarCorreo("cotizacion") };
          return {};
        }),
      ver: async () => ({ lineas: [], totales: { subtotal_neto: "0.00", iva: "0.00", total: "0.00" } }),
      guardar: async (m) => {
        saved.push(m);
      },
    }),
    retryDelayMs: 0,
    getLimits: over.limits ? async () => over.limits! : undefined,
  });
  const closes: string[] = [];
  const bridge = factory({ sessionId: "s1", send: (m) => sent.push(m), close: (m) => closes.push(m) });
  const msg = (m: LiveMessage) => links.at(-1)!.cb.onmessage(m);
  return { bridge, links, sent, saved, msg, closes };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

describe("buildLiveConfig (RN-03.12)", () => {
  it("activa reanudación y compresión de contexto", () => {
    const c = buildLiveConfig("prompt", "h1", []);
    expect(c.sessionResumption).toEqual({ handle: "h1" });
    expect(c.contextWindowCompression).toHaveProperty("slidingWindow");
    expect(c.inputAudioTranscription).toBeDefined();
    expect(c.outputAudioTranscription).toBeDefined();
  });
  it("sin handle activa reanudación igualmente", () => {
    expect(buildLiveConfig("p", null, []).sessionResumption).toEqual({});
  });
});

describe("puente Gemini Live", () => {
  it("RN-03.5: Paula habla primero (dispara el saludo al conectar)", async () => {
    const s = setup();
    await tick();
    expect(s.links[0]!.link.texts.length).toBe(1);
  });

  it("reenvía audio del cliente y audio de Paula; interrupted llega al navegador (RN-03.8)", async () => {
    const s = setup();
    await tick();
    await s.bridge.onClientMessage({ type: "audio", data: "AAA" });
    expect(s.links[0]!.link.audio).toEqual(["AAA"]);
    s.msg({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "BBB", mimeType: "audio/pcm;rate=24000" } }] } } });
    s.msg({ serverContent: { interrupted: true } });
    expect(s.sent).toContainEqual({ type: "audio", data: "BBB" });
    expect(s.sent).toContainEqual({ type: "interrupted" });
  });

  it("CA-03.10 / RN-03.19: guarda transcripción de ambos lados y tools en orden", async () => {
    const s = setup({ ejecutar: async () => ({ resultados: [], categorias_disponibles: [] }) });
    await tick();
    s.msg({ serverContent: { inputTranscription: { text: "necesito " } } });
    s.msg({ serverContent: { inputTranscription: { text: "cemento" } } });
    s.msg({ toolCall: { functionCalls: [{ id: "f1", name: "buscar_productos", args: { consulta: "cemento" } }] } });
    await tick();
    s.msg({ serverContent: { outputTranscription: { text: "Tengo " } } });
    s.msg({ serverContent: { outputTranscription: { text: "dos opciones." }, turnComplete: true } });
    await tick();
    expect(s.saved.map((m) => [m.rol, m.contenido ?? m.tool])).toEqual([
      ["cliente", "necesito cemento"],
      ["tool", "buscar_productos"],
      ["paula", "Tengo dos opciones."],
    ]);
    expect(s.sent).toContainEqual({ type: "transcript", role: "paula", text: "Tengo dos opciones." });
  });

  it("RN-04.15: eventos del servidor según la tool", async () => {
    const salidas: Record<string, unknown> = {
      buscar_productos: { resultados: [{ sku: "A" }], categorias_disponibles: [] },
      agregar_item: { agregado: true },
      finalizar_cotizacion: { finalizada: true, folio: "COT-2026-0001", url: "http://x/c/tok" },
    };
    const s = setup({ ejecutar: async (n) => salidas[n] ?? {} });
    await tick();
    for (const name of ["buscar_productos", "agregar_item", "finalizar_cotizacion"]) {
      s.msg({ toolCall: { functionCalls: [{ id: name, name, args: {} }] } });
      await tick();
    }
    const tipos = s.sent.map((m) => m.type);
    expect(tipos).toContain("productos_sugeridos");
    expect(tipos).toContain("cotizacion_actualizada");
    expect(s.sent).toContainEqual({ type: "cotizacion_finalizada", url: "http://x/c/tok" });
    expect(s.links[0]!.link.responses).toHaveLength(3);
  });

  it("pedir_correo emite el evento y espera el mensaje correo del cliente", async () => {
    const s = setup();
    await tick();
    s.msg({ toolCall: { functionCalls: [{ id: "p", name: "pedir_correo", args: { motivo: "cotizacion" } }] } });
    await tick();
    expect(s.sent).toContainEqual({ type: "pedir_correo" });
    expect(s.links[0]!.link.responses).toHaveLength(0);
    await s.bridge.onClientMessage({ type: "correo", correo: "ana@yopmail.com" });
    await tick();
    expect(s.links[0]!.link.responses).toHaveLength(1);
    expect(JSON.stringify(s.links[0]!.link.responses[0])).toContain("ana@yopmail.com");
  });

  it("CA-03.6 / RN-03.12: goAway reconecta con el handle sin avisar al cliente", async () => {
    const s = setup();
    await tick();
    s.msg({ sessionResumptionUpdate: { newHandle: "H1", resumable: true } });
    s.msg({ goAway: { timeLeft: "30s" } });
    await tick();
    expect(s.links).toHaveLength(2);
    expect(s.links[1]!.handle).toBe("H1");
    expect(s.links[1]!.link.texts).toHaveLength(0); // no vuelve a saludar
    expect(s.links[0]!.link.closed).toBe(true);
    expect(s.sent.some((m) => m.type === "error" || m.type === "fin")).toBe(false);
    await s.bridge.onClientMessage({ type: "audio", data: "ZZZ" });
    expect(s.links[1]!.link.audio).toEqual(["ZZZ"]);
  });

  it("RN-03.18: corte inesperado reintenta hasta 3 veces y luego avisa", async () => {
    const s = setup({ connectFails: 3 });
    await tick();
    s.links[0]!.cb.onclose?.();
    await tick();
    await tick();
    expect(s.sent).toContainEqual({ type: "error", message: "Se perdió la conexión" });
  });

  it("RN-03.18: un reintento exitoso no avisa", async () => {
    const s = setup({ connectFails: 2 });
    await tick();
    s.links[0]!.cb.onclose?.();
    await tick();
    await tick();
    expect(s.links).toHaveLength(2);
    expect(s.sent.some((m) => m.type === "error")).toBe(false);
  });

  it("close cierra el enlace y no reintenta", async () => {
    const s = setup();
    await tick();
    const l = s.links[0]!;
    await s.bridge.close("cliente_desconectado");
    expect(l.link.closed).toBe(true);
    l.cb.onclose?.();
    await tick();
    expect(s.links).toHaveLength(1);
  });
});

void vi;

describe("silencios y duración (RN-03.11, RN-03.12)", () => {
  const paulaTermina = (s: ReturnType<typeof setup>) => s.msg({ serverContent: { turnComplete: true } });

  it("CA-03.4: 10 s de silencio -> pregunta si sigue; tras 2 avisos sin respuesta, se despide y cierra", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ limits: { silencio_seg: 10, duracion_max_min: 15 } });
      await vi.advanceTimersByTimeAsync(5);
      paulaTermina(s);
      await vi.advanceTimersByTimeAsync(9_000);
      expect(s.links[0]!.link.texts.length).toBe(1);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(s.links[0]!.link.texts.length).toBe(2);
      paulaTermina(s);
      await vi.advanceTimersByTimeAsync(10_500);
      expect(s.links[0]!.link.texts.length).toBe(3);
      paulaTermina(s);
      await vi.advanceTimersByTimeAsync(10_500);
      expect(s.links[0]!.link.texts.length).toBe(4); // despedida
      expect(s.closes).toEqual([]);
      paulaTermina(s);
      await vi.advanceTimersByTimeAsync(10);
      expect(s.sent).toContainEqual({ type: "fin", motivo: "silencio" });
      expect(s.closes).toEqual(["silencio"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("la voz del cliente reinicia el conteo de avisos", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ limits: { silencio_seg: 10, duracion_max_min: 15 } });
      await vi.advanceTimersByTimeAsync(5);
      paulaTermina(s);
      await vi.advanceTimersByTimeAsync(10_500);
      expect(s.links[0]!.link.texts.length).toBe(2);
      s.msg({ serverContent: { inputTranscription: { text: "sí, aquí estoy" } } });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(s.links[0]!.link.texts.length).toBe(2);
      paulaTermina(s);
      await vi.advanceTimersByTimeAsync(10_500);
      expect(s.links[0]!.link.texts.length).toBe(3);
      expect(s.closes).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("RN-03.11: cliente hablando largo sin transcripción aún no recibe '¿sigues ahí?'", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ limits: { silencio_seg: 10, duracion_max_min: 15 } });
      await vi.advanceTimersByTimeAsync(5);
      paulaTermina(s);
      const voz = Buffer.from(new Int16Array(1600).fill(4000).buffer).toString("base64");
      for (let i = 0; i < 30; i++) {
        await vi.advanceTimersByTimeAsync(1_000);
        await s.bridge.onClientMessage({ type: "audio", data: voz });
      }
      expect(s.links[0]!.link.texts.length).toBe(1); // solo el saludo
      paulaTermina(s); // Paula responde y el cliente calla: el aviso sigue funcionando
      await vi.advanceTimersByTimeAsync(10_500);
      expect(s.links[0]!.link.texts.length).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("CA-03.5: a los 14 min propone finalizar; a los 15 min la sesión se cierra", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ limits: { silencio_seg: 100000, duracion_max_min: 15 } });
      await vi.advanceTimersByTimeAsync(5);
      await vi.advanceTimersByTimeAsync(14 * 60_000);
      expect(s.links[0]!.link.texts.length).toBe(2);
      expect(s.links[0]!.link.texts[1]).toMatch(/finaliz/i);
      expect(s.closes).toEqual([]);
      await vi.advanceTimersByTimeAsync(60_000 + 10_000);
      expect(s.sent).toContainEqual({ type: "fin", motivo: "duracion_maxima" });
      expect(s.closes).toEqual(["duracion_maxima"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("close cancela los temporizadores", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ limits: { silencio_seg: 10, duracion_max_min: 1 } });
      await vi.advanceTimersByTimeAsync(5);
      await s.bridge.close("x");
      await vi.advanceTimersByTimeAsync(120_000);
      expect(s.closes).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("CA-03.8: corte de red", () => {
  it("el corte con handle reabre con reanudación sin avisar al cliente", async () => {
    const s = setup();
    await tick();
    s.msg({ sessionResumptionUpdate: { resumable: true, newHandle: "H1" } });
    s.links[0]!.cb.onclose?.();
    await tick();
    expect(s.links[1]!.handle).toBe("H1");
    expect(s.sent.find((m) => m.type === "error")).toBeUndefined();
  });
});

describe("CA-03.9: escalamiento a nivel puente", () => {
  it("la tool call escalar_a_humano ejecuta la tool real y la conversación queda escalada", async () => {
    const escaladas: string[] = [];
    const deps = {
      conversacionId: "c1",
      cotizaciones: { marcarEscalada: async (_c: string, m: string) => void escaladas.push(m) },
    } as unknown as Parameters<typeof escalarAHumano>[0];
    const s = setup({ ejecutar: async (name, args) => (name === "escalar_a_humano" ? escalarAHumano(deps, args) : {}) });
    await tick();
    s.msg({ toolCall: { functionCalls: [{ id: "e1", name: "escalar_a_humano", args: { motivo: "pidió hablar con una persona" } }] } });
    await tick();
    expect(escaladas).toEqual(["pidió hablar con una persona"]);
    expect(s.links[0]!.link.responses).toEqual([{ id: "e1", name: "escalar_a_humano", response: { output: { escalada: true } } }]);
    expect(s.saved.find((m) => m.tool === "escalar_a_humano")).toBeDefined();
  });
});
