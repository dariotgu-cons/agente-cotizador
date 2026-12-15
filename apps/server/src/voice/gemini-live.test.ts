import { escalarAHumano } from "@paula/agent";
import { describe, expect, it, vi } from "vitest";
import {
  buildLiveConfig,
  createGeminiLiveBridgeFactory,
  type LiveCallbacks,
  type LiveLink,
  type LiveMessage,
  type VoiceLimits,
} from "./gemini-live.js";
import type { ServerMessage } from "./protocol.js";

class FakeLink implements LiveLink {
  userTexts: string[] = [];
  audioEnds = 0;
  sendUserText(t: string) {
    this.userTexts.push(t);
  }
  endAudioStream() {
    this.audioEnds++;
  }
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
    guardados?: string[];
    onSolicitar?: (pide: () => Promise<string | null>) => void;
    limits?: Partial<VoiceLimits>;
    /** Por defecto 0: las pruebas empiezan con el saludo ya sonado. */
    saludoMaxMs?: number;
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
    createDeps: async ({ solicitarCorreo }) => (over.onSolicitar?.(() => solicitarCorreo("cotizacion")), {
      guardarCorreo: async (c) => {
        if (!c.includes("@")) return null;
        over.guardados?.push(c);
        return c;
      },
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
    saludoMaxMs: over.saludoMaxMs ?? 0,
    getLimits: over.limits ? async () => over.limits! : undefined,
    fraseEspera: () => ({ audio: ["ESPERA=="], texto: "Un momento, lo estoy revisando." }),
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
  it("T-2.6: cierra el turno del cliente antes para responder más rápido (CA-03.11)", () => {
    const vad = buildLiveConfig("p", null, []).realtimeInputConfig?.automaticActivityDetection;
    expect(vad?.endOfSpeechSensitivity).toBe("END_SENSITIVITY_HIGH");
    expect(vad?.silenceDurationMs).toBe(500);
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

  it("RN-01.12: la imagen va al navegador pero no al modelo", async () => {
    const salida = { resultados: [{ sku: "A", imagen_url: "/a.svg" }], categorias_disponibles: [] };
    const s = setup({ ejecutar: async () => salida });
    await tick();
    s.msg({ toolCall: { functionCalls: [{ id: "f", name: "buscar_productos", args: {} }] } });
    await tick();
    expect(JSON.stringify(s.links[0]!.link.responses)).not.toContain("imagen_url");
    expect(s.sent).toContainEqual({ type: "productos_sugeridos", productos: salida.resultados });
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

  const pedir = (s: ReturnType<typeof setup>, id: string, args: Record<string, unknown> = {}) =>
    s.msg({ toolCall: { functionCalls: [{ id, name: "pedir_correo", args: { motivo: "cotizacion", ...args } }] } });

  it("CA-03.13: el correo que guarda la tool se muestra en pantalla", async () => {
    const s = setup({ ejecutar: async () => ({ correo: "ana@yopmail.com" }) });
    await tick();
    pedir(s, "p", { correo: "ana@yopmail.com" });
    await tick();
    expect(s.sent).toContainEqual({ type: "correo_guardado", correo: "ana@yopmail.com" });
    expect(s.sent.some((m) => m.type === "pedir_correo")).toBe(false);
  });

  it("RN-03.15: 'Corregir' guarda el correo aunque ninguna tool lo espere", async () => {
    const guardados: string[] = [];
    const s = setup({ guardados });
    await tick();
    await s.bridge.onClientMessage({ type: "correo", correo: "luis@yopmail.com" });
    await tick();
    expect(guardados).toEqual(["luis@yopmail.com"]);
    expect(s.sent).toContainEqual({ type: "correo_guardado", correo: "luis@yopmail.com" });
    await s.bridge.onClientMessage({ type: "correo", correo: "malo" });
    await tick();
    expect(guardados).toHaveLength(1);
    expect(s.sent).toContainEqual({ type: "pedir_correo" });
  });

  it("dictarlo con el campo abierto libera la espera anterior y lo escrito sigue llegando", async () => {
    let pide!: () => Promise<string | null>;
    const s = setup({
      onSolicitar: (f) => (pide = f),
      ejecutar: async (_n, a) => ({ correo: (a as { correo?: string }).correo ?? (await pide()) }),
    });
    await tick();
    pedir(s, "1");
    await tick();
    pedir(s, "2", { correo: "ana@yopmail.com" });
    await tick();
    await s.bridge.onClientMessage({ type: "texto", texto: "hola" });
    await tick();
    expect(s.links[0]!.link.userTexts).toContain("hola");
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

const pcm = (amplitud: number, ms = 100) =>
  Buffer.from(new Int16Array(16 * ms).fill(amplitud).buffer).toString("base64");

describe("fin de turno y mensaje escrito (RN-03.20, RN-03.24)", () => {
  it("RN-03.20: silenciar cierra el flujo de audio para que Paula procese el turno", async () => {
    const s = setup();
    await tick();
    await s.bridge.onClientMessage({ type: "audio", data: pcm(4000) });
    await s.bridge.onClientMessage({ type: "mic", activo: false });
    expect(s.links[0]!.link.audioEnds).toBe(1);
  });

  it("RN-03.24: el texto escrito va a Gemini, vuelve como transcripción y queda en mensajes", async () => {
    const s = setup();
    await tick();
    await s.bridge.onClientMessage({ type: "texto", texto: "quiero 20 sacos de cemento" });
    s.msg({ serverContent: { outputTranscription: { text: "Claro." }, turnComplete: true } });
    await tick();
    expect(s.links[0]!.link.userTexts).toEqual(["quiero 20 sacos de cemento"]);
    expect(s.sent).toContainEqual({ type: "transcript", role: "user", text: "quiero 20 sacos de cemento" });
    expect(s.saved.map((m) => [m.rol, m.contenido])).toEqual([
      ["cliente", "quiero 20 sacos de cemento"],
      ["paula", "Claro."],
    ]);
  });

  it("RN-03.24: lo escrito durante una tool se envía después, para no cancelarla", async () => {
    let terminar = () => {};
    const s = setup({ ejecutar: () => new Promise((r) => (terminar = () => r({}))) });
    await tick();
    s.msg({ toolCall: { functionCalls: [{ id: "t", name: "buscar_productos", args: {} }] } });
    await s.bridge.onClientMessage({ type: "texto", texto: "y arena" });
    expect(s.links[0]!.link.userTexts).toEqual([]);
    terminar();
    await tick();
    expect(s.links[0]!.link.responses).toHaveLength(1);
    expect(s.links[0]!.link.userTexts).toEqual(["y arena"]);
  });

  it("RN-03.24: un texto escrito antes de conectar no se pierde", async () => {
    const s = setup();
    await s.bridge.onClientMessage({ type: "texto", texto: "hola" });
    await tick();
    expect(s.links[0]!.link.userTexts).toEqual(["hola"]);
    expect(s.saved.map((m) => m.contenido)).toEqual(["hola"]);
  });
});

describe("micrófono silenciado y aviso de silencio (CA-03.19, RN-03.11, DEC-43)", () => {
  const turno = { serverContent: { turnComplete: true } };
  const esperar = () => new Promise((r) => setTimeout(r, 120));

  it("silenciado no pregunta ni cierra, tampoco después de escribir", async () => {
    const s = setup({ limits: { silencio_seg: 0.02 } });
    await tick();
    s.msg(turno);
    await s.bridge.onClientMessage({ type: "mic", activo: false });
    await esperar();
    await s.bridge.onClientMessage({ type: "texto", texto: "20 sacos" });
    s.msg(turno);
    await esperar();
    expect(s.links[0]!.link.texts).toHaveLength(1); // solo el saludo
    expect(s.closes).toEqual([]);
  });

  it("al reactivar el micrófono vuelve a contar el silencio", async () => {
    const s = setup({ limits: { silencio_seg: 0.02 } });
    await tick();
    await s.bridge.onClientMessage({ type: "mic", activo: false });
    await s.bridge.onClientMessage({ type: "mic", activo: true });
    await esperar();
    expect(s.links[0]!.link.texts.length).toBeGreaterThan(1);
  });
});

describe("ruido y umbral_voz (RN-03.21)", () => {
  it("la detección de inicio de voz de Gemini usa sensibilidad baja", () => {
    const c = buildLiveConfig("p", null, []);
    expect(c.realtimeInputConfig?.automaticActivityDetection?.startOfSpeechSensitivity).toBe("START_SENSITIVITY_LOW");
  });

  it("el ruido bajo umbral_voz llega a Gemini como silencio; la voz pasa intacta", async () => {
    const s = setup({ limits: { umbral_voz: 1000 } });
    await tick();
    await s.bridge.onClientMessage({ type: "audio", data: pcm(800) });
    await s.bridge.onClientMessage({ type: "audio", data: pcm(4000) });
    expect(s.links[0]!.link.audio).toEqual([pcm(0), pcm(4000)]);
  });

  it("no recorta el final de las palabras: deja pasar el audio bajo justo después de la voz", async () => {
    const s = setup({ limits: { umbral_voz: 1000 } });
    await tick();
    await s.bridge.onClientMessage({ type: "audio", data: pcm(4000) });
    for (let i = 0; i < 8; i++) await s.bridge.onClientMessage({ type: "audio", data: pcm(800) });
    const audio = s.links[0]!.link.audio;
    expect(audio[1]).toBe(pcm(800));
    expect(audio.at(-1)).toBe(pcm(0));
  });
});

describe("registro de interrupciones (diagnóstico RN-03.21)", () => {
  it("registra hora, si Paula hablaba y la energía del micrófono, sin audio ni texto", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const s = setup();
      await tick();
      await s.bridge.onClientMessage({ type: "audio", data: pcm(4000) });
      s.msg({ serverContent: { inputTranscription: { text: "ana@yopmail.com" } } });
      s.msg({ serverContent: { modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(48_000).toString("base64") } }] } } });
      s.msg({ serverContent: { interrupted: true } });
      const linea = log.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[voz] interrupted "))!;
      const datos = JSON.parse(linea.slice("[voz] interrupted ".length));
      expect(datos.hora).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(datos.paula_hablaba).toBe(true);
      expect(datos.rms_mic_max).toBe(4000);
      expect(linea).not.toContain("yopmail");
      expect(linea.length).toBeLessThan(300);
    } finally {
      log.mockRestore();
    }
  });
});

describe("frase de espera (RN-03.23)", () => {
  const lenta = (ms: number) => async () => {
    await new Promise((r) => setTimeout(r, ms));
    return {};
  };
  const esperas = (s: ReturnType<typeof setup>) => s.sent.filter((m) => m.type === "audio" && m.data === "ESPERA==");
  const llamar = (s: ReturnType<typeof setup>, name: string, id = name) =>
    s.msg({ toolCall: { functionCalls: [{ id, name, args: {} }] } });

  async function conReloj(fn: () => Promise<void>) {
    vi.useFakeTimers();
    try {
      await fn();
    } finally {
      vi.useRealTimers();
    }
  }

  it("CA-03.15: tool que tarda más de espera_tool_ms -> frase de espera", () =>
    conReloj(async () => {
      const s = setup({ ejecutar: lenta(3_000), limits: { espera_tool_ms: 1_500 } });
      await vi.advanceTimersByTimeAsync(5);
      llamar(s, "buscar_productos");
      await vi.advanceTimersByTimeAsync(1_400);
      expect(esperas(s)).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(200);
      expect(esperas(s)).toHaveLength(1);
      // No le habla a Gemini: hacerlo cancelaría la tool en curso.
      expect(s.links[0]!.link.texts).toHaveLength(1);
      expect(s.links[0]!.link.userTexts).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(s.links[0]!.link.responses).toHaveLength(1);
      expect(s.saved.find((m) => m.rol === "paula")?.contenido).toMatch(/un momento/i);
    }));

  it("tool rápida: no dice nada", () =>
    conReloj(async () => {
      const s = setup({ ejecutar: lenta(500) });
      await vi.advanceTimersByTimeAsync(5);
      llamar(s, "buscar_productos");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(esperas(s)).toHaveLength(0);
    }));

  it("una sola vez por turno, y vuelve a estar disponible en el siguiente", () =>
    conReloj(async () => {
      const s = setup({ ejecutar: lenta(2_000) });
      await vi.advanceTimersByTimeAsync(5);
      llamar(s, "buscar_productos", "a");
      await vi.advanceTimersByTimeAsync(1_600);
      s.msg({ serverContent: { turnComplete: true } }); // termina la propia frase de espera, la tool sigue
      await vi.advanceTimersByTimeAsync(600);
      llamar(s, "ver_cotizacion", "b");
      await vi.advanceTimersByTimeAsync(2_500);
      expect(esperas(s)).toHaveLength(1);
      s.msg({ serverContent: { turnComplete: true } });
      llamar(s, "ver_cotizacion", "c");
      await vi.advanceTimersByTimeAsync(2_500);
      expect(esperas(s)).toHaveLength(2);
    }));

  it("esperar el correo del cliente no cuenta como tool lenta", () =>
    conReloj(async () => {
      const s = setup();
      await vi.advanceTimersByTimeAsync(5);
      llamar(s, "pedir_correo");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(esperas(s)).toHaveLength(0);
    }));

  it("close cancela la frase de espera", () =>
    conReloj(async () => {
      const s = setup({ ejecutar: lenta(3_000) });
      await vi.advanceTimersByTimeAsync(5);
      llamar(s, "buscar_productos");
      await s.bridge.close("x");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(esperas(s)).toHaveLength(0);
    }));
});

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

  it("RN-03.11/RN-03.21: un golpe sin palabras no apaga el '¿sigues ahí?' ni reinicia los avisos", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ limits: { silencio_seg: 10, duracion_max_min: 15 } });
      await vi.advanceTimersByTimeAsync(5);
      const golpe = () => s.bridge.onClientMessage({ type: "audio", data: pcm(4000) });
      for (let aviso = 0; aviso < 3; aviso++) {
        paulaTermina(s);
        await vi.advanceTimersByTimeAsync(5_000);
        await golpe();
        await vi.advanceTimersByTimeAsync(9_000);
        expect(s.links[0]!.link.texts.length).toBe(aviso + 1); // se cuenta desde el golpe
        await vi.advanceTimersByTimeAsync(1_500);
        expect(s.links[0]!.link.texts.length).toBe(aviso + 2);
      }
      expect(s.links[0]!.link.texts.at(-1)).toMatch(/despídete/i);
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

describe("confirmación en pantalla (RN-04.18)", () => {
  const unaLinea = { lineas: [{ sku: "A" }], totales: { subtotal_neto: "1.00", iva: "0.13", total: "1.13" } };
  const llamar = async (nombres: string[], cotizacion: unknown = unaLinea, ver: unknown = {}) => {
    const sent: ServerMessage[] = [];
    let cb!: LiveCallbacks;
    const bridge = createGeminiLiveBridgeFactory({
      connect: async (_h, c) => {
        cb = c;
        return new FakeLink();
      },
      createDeps: async () => ({
        ejecutar: async (n) => (n === "registrar_cliente" ? { cliente_id: "c1" } : ver),
        ver: async () => cotizacion,
        guardar: async () => {},
        guardarCorreo: async () => null,
      }),
    })({ sessionId: "s", send: (m) => sent.push(m) });
    await tick();
    for (const name of nombres) {
      cb.onmessage({ toolCall: { functionCalls: [{ id: name, name, args: {} }] } });
      await tick();
    }
    await bridge.close("fin");
    return sent.filter((m) => m.type === "cotizacion_actualizada");
  };

  it("ver_cotizacion con cliente registrado pide confirmación en pantalla", async () => {
    const [ev] = await llamar(["registrar_cliente", "ver_cotizacion"]);
    expect(ev).toEqual({ type: "cotizacion_actualizada", cotizacion: unaLinea, confirmar: true });
  });
  it("con la cotización ya finalizada no vuelve a pedirla (RN-04.18)", async () => {
    const [ev] = await llamar(["registrar_cliente", "ver_cotizacion"], unaLinea, { folio: "COT-2026-0001" });
    expect(ev).not.toHaveProperty("confirmar");
  });
  it("sin nombre de cliente o sin líneas no la pide", async () => {
    expect((await llamar(["ver_cotizacion"]))[0]).not.toHaveProperty("confirmar");
    const vacia = { lineas: [], totales: unaLinea.totales };
    expect((await llamar(["registrar_cliente", "ver_cotizacion"], vacia))[0]).not.toHaveProperty("confirmar");
  });
});

describe("latencia de respuesta (T-2.6, CA-03.11)", () => {
  it("va del último audio con voz al primer audio de Paula, sin contar eco ni ruido bajo el umbral", async () => {
    let t = 0;
    const reloj = vi.spyOn(Date, "now").mockImplementation(() => t);
    const registros: number[][] = [];
    const etapas: string[] = [];
    let cb!: LiveCallbacks;
    const bridge = createGeminiLiveBridgeFactory({
      connect: async (_h, c) => {
        cb = c;
        return new FakeLink();
      },
      createDeps: async () => ({ ejecutar: async () => ({}), ver: async () => ({}), guardar: async () => {}, guardarCorreo: async () => null }),
      onMetrics: (r) => void registros.push(r.latencias_ms),
      timing: (e) => void (e.startsWith("ultima voz") && etapas.push(e)),
    })({ sessionId: "s1", send: () => {}, close: () => {} });
    await tick();
    const audioPaula: LiveMessage = { serverContent: { modelTurn: { parts: [{ inlineData: { data: "BBB" } }] } } };
    cb.onmessage({ serverContent: { turnComplete: true } });

    t = 1000; await bridge.onClientMessage({ type: "audio", data: pcm(4000) }); // fin real de la voz
    t = 1500; await bridge.onClientMessage({ type: "audio", data: pcm(100) }); // ruido: no cuenta
    t = 2190; cb.onmessage({ serverContent: { inputTranscription: { text: "cemento" } } });
    t = 2200; cb.onmessage(audioPaula);
    t = 2300; await bridge.onClientMessage({ type: "audio", data: pcm(4000) }); // eco de Paula
    t = 2305; cb.onmessage(audioPaula);
    cb.onmessage({ serverContent: { turnComplete: true } });
    await bridge.close("fin");
    reloj.mockRestore();

    expect(registros).toEqual([[1200]]);
    expect(etapas).toHaveLength(1);
  });
});

describe("cierre al finalizar la cotización (T-2.7, RN-03.6)", () => {
  const audio: LiveMessage = { serverContent: { modelTurn: { parts: [{ inlineData: { data: "BBB" } }] } } };
  const fin = { type: "fin", motivo: "cotizacion_finalizada" };

  async function finalizar(salida: unknown = { finalizada: true, folio: "COT-2026-0001", url: "http://x/c/tok" }) {
    const s = setup({ ejecutar: async () => salida });
    await tick();
    s.msg({ toolCall: { functionCalls: [{ id: "f", name: "finalizar_cotizacion", args: {} }] } });
    await tick();
    return s;
  }

  it("cierra cuando Paula termina de despedirse, no antes", async () => {
    const s = await finalizar();
    expect(s.closes).toEqual([]);
    s.msg({ serverContent: { turnComplete: true } }); // todavía no ha dicho nada
    expect(s.closes).toEqual([]);
    s.msg(audio);
    s.msg({ serverContent: { outputTranscription: { text: "Listo, hasta pronto." } } });
    expect(s.closes).toEqual([]);
    s.msg({ serverContent: { turnComplete: true } });
    expect(s.closes).toEqual(["cotizacion_finalizada"]);
    expect(s.sent.at(-1)).toEqual(fin);
    expect(s.sent).toContainEqual({ type: "transcript", role: "paula", text: "Listo, hasta pronto." });
    expect(s.links[0]!.link.texts).toHaveLength(1); // solo el saludo: la despedida la pide el prompt
  });

  it("si el cliente la interrumpe, espera la respuesta siguiente", async () => {
    const s = await finalizar();
    s.msg(audio);
    s.msg({ serverContent: { interrupted: true } });
    s.msg({ serverContent: { turnComplete: true } });
    expect(s.closes).toEqual([]);
    s.msg(audio);
    s.msg({ serverContent: { turnComplete: true } });
    expect(s.closes).toEqual(["cotizacion_finalizada"]);
  });

  it("si Gemini no contesta, cierra tras la gracia", async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ ejecutar: async () => ({ finalizada: true, url: "http://x/c/tok" }) });
      await vi.advanceTimersByTimeAsync(0);
      s.msg({ toolCall: { functionCalls: [{ id: "f", name: "finalizar_cotizacion", args: {} }] } });
      await vi.advanceTimersByTimeAsync(7_000);
      expect(s.closes).toEqual([]);
      s.msg(audio); // mientras siga llegando audio, la gracia vuelve a empezar
      await vi.advanceTimersByTimeAsync(7_000);
      expect(s.closes).toEqual([]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(s.closes).toEqual(["cotizacion_finalizada"]);
      expect(s.sent.filter((m) => m.type === "fin")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("una finalización rechazada no cierra la sesión", async () => {
    const s = await finalizar({ finalizada: false, motivo: "falta_cliente" });
    s.msg(audio);
    s.msg({ serverContent: { turnComplete: true } });
    expect(s.closes).toEqual([]);
  });
});

describe("el saludo no se corta ni se repite (T-2.10, RN-03.8, RN-03.21, DEC-45)", () => {
  const voz = () => ({ type: "audio" as const, data: pcm(4000) });
  /** 1 s de audio de Paula (PCM16 a 24 kHz). */
  const saludo = {
    serverContent: { modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(48_000).toString("base64") } }] } },
  };
  const fin = { serverContent: { turnComplete: true } };

  async function conReloj(prueba: (s: ReturnType<typeof setup>, avanzar: (ms: number) => void) => Promise<void>) {
    let t = 1_000_000;
    const reloj = vi.spyOn(Date, "now").mockImplementation(() => t);
    try {
      const s = setup({ saludoMaxMs: 15_000 });
      await tick();
      await prueba(s, (ms) => (t += ms));
    } finally {
      reloj.mockRestore();
    }
  }

  it("el micrófono no llega a Gemini hasta que el saludo termina de sonar", () =>
    conReloj(async (s, avanzar) => {
      const enviado = () => s.links[0]!.link.audio;
      await s.bridge.onClientMessage(voz()); // Paula aún no habla
      s.msg(saludo);
      await s.bridge.onClientMessage(voz()); // generándose
      s.msg(fin);
      avanzar(900); // generado, pero todavía sonando en el navegador
      await s.bridge.onClientMessage(voz());
      expect(enviado()).toEqual([]);
      avanzar(1_000);
      await s.bridge.onClientMessage(voz());
      expect(enviado()).toEqual([pcm(4000)]);
    }));

  it("solo aplica al saludo: después se puede interrumpir a Paula (CA-03.2)", () =>
    conReloj(async (s, avanzar) => {
      s.msg(saludo);
      s.msg(fin);
      avanzar(2_000);
      await s.bridge.onClientMessage(voz());
      s.msg(saludo); // segunda respuesta, sonando
      await s.bridge.onClientMessage(voz());
      expect(s.links[0]!.link.audio).toHaveLength(2);
    }));

  it("si el saludo nunca termina, el micrófono se abre al pasar el tope", () =>
    conReloj(async (s, avanzar) => {
      avanzar(15_000);
      await s.bridge.onClientMessage(voz());
      expect(s.links[0]!.link.audio).toEqual([pcm(4000)]);
    }));

  it("si lo escrito interrumpe el saludo, el micrófono se abre de inmediato (RN-03.24)", () =>
    conReloj(async (s) => {
      s.msg(saludo);
      await s.bridge.onClientMessage({ type: "texto", texto: "quiero cemento" });
      s.msg({ serverContent: { interrupted: true } });
      await s.bridge.onClientMessage(voz());
      expect(s.links[0]!.link.audio).toEqual([pcm(4000)]);
    }));

  it("si la conexión se renueva durante el saludo, el micrófono no queda retenido ni se repite el saludo", () =>
    conReloj(async (s) => {
      s.msg({ goAway: { timeLeft: "1s" } });
      await tick();
      await s.bridge.onClientMessage(voz());
      expect(s.links[1]!.link.audio).toEqual([pcm(4000)]);
      expect(s.links[1]!.link.texts).toEqual([]);
    }));
});
