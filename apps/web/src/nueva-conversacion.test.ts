/// <reference types="node" />
// T-2.8: al cerrarse la sesión se puede iniciar otra conversación sin recargar la página (RN-03.4, RN-03.6).
// Sin jsdom: los elementos salen de index.html y solo tienen lo que main.ts usa.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerEvent, VoiceClientOptions } from "./ws.js";

const sesiones = vi.hoisted(() => [] as VoiceClientOptions[]);
const pasos = vi.hoisted(() => [] as string[]);

vi.mock("./ws.js", () => ({
  VoiceClient: class {
    micError = null;
    muted = false;
    canMute = true;
    ready = true;
    player = { playing: false };
    constructor(opts: VoiceClientOptions) {
      sesiones.push(opts);
    }
    prepare = async () => void pasos.push("microfono");
    start = async (url: string) => void pasos.push(`ws ${url}`);
    discard = () => void pasos.push("descartar");
    stop = () => {};
    drain = async () => {};
    sendTexto = () => true;
    sendCorreo = () => {};
  },
}));

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

class FakeElement {
  hidden: boolean;
  disabled = false;
  textContent = "";
  innerHTML = "";
  value = "";
  href = "";
  dataset: Record<string, string> = {};
  private readonly listeners = new Map<string, (ev: unknown) => void>();
  constructor(tag: string) {
    this.hidden = /\shidden[\s>/]/.test(tag);
  }
  addEventListener(type: string, fn: (ev: unknown) => void) {
    this.listeners.set(type, fn);
  }
  click() {
    this.listeners.get("click")?.({});
  }
  setAttribute() {}
  focus() {}
  scrollIntoView() {}
  querySelector() {
    return null;
  }
}

let els: Map<string, FakeElement>;
const $ = (id: string) => els.get(id)!;
const fetchMock = vi.fn();
const conToken = { ok: true, json: async () => ({ token: "t" }) };
const evento = (e: ServerEvent) => sesiones.at(-1)!.onEvent!(e);
const asentar = () => new Promise((r) => setTimeout(r, 0));

beforeEach(async () => {
  vi.resetModules();
  sesiones.length = 0;
  els = new Map([...html.matchAll(/<\w+\b[^>]*\bid="([\w-]+)"[^>]*>/g)].map((m) => [m[1]!, new FakeElement(m[0])]));
  pasos.length = 0;
  fetchMock.mockReset().mockImplementation(async () => (pasos.push("sesion"), conToken));
  vi.stubGlobal("document", { getElementById: $, addEventListener: () => {} });
  vi.stubGlobal("location", { protocol: "https:", host: "x" });
  vi.stubGlobal("HTMLImageElement", class {});
  vi.stubGlobal("fetch", fetchMock);
  await import("./main.js");
});

/** Una conversación completa hasta que el servidor cierra la sesión. */
async function cotizarYCerrar() {
  $("btn-hablar").click();
  await asentar();
  evento({ type: "ready" });
  evento({ type: "productos_sugeridos", productos: [{ sku: "A", nombre: "Cemento", precio_unitario: "9.75" }] });
  evento({
    type: "cotizacion_actualizada",
    cotizacion: { lineas: [{ sku: "A", nombre: "Cemento", cantidad: 2 }], totales: { total: "22.04" } },
  });
  evento({ type: "cotizacion_finalizada", url: "/c/abc" });
  evento({ type: "fin" });
  await asentar();
}

describe("T-2.8 iniciar otra conversación al cerrarse la sesión", () => {
  it("el botón aparece solo al cerrarse la sesión, junto al enlace y al aviso", async () => {
    expect($("btn-nueva").hidden).toBe(true);
    $("btn-hablar").click();
    await asentar();
    evento({ type: "ready" });
    expect($("btn-nueva").hidden).toBe(true);
    await cotizarYCerrar();
    expect($("btn-nueva").hidden).toBe(false);
    expect($("btn-ver").hidden).toBe(false);
    expect($("btn-ver").href).toBe("/c/abc");
    expect($("aviso").hidden).toBe(false); // RN-03.4
  });

  it("al pulsarlo abre otra sesión con la pantalla limpia", async () => {
    await cotizarYCerrar();
    $("btn-nueva").click();
    await asentar();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sesiones).toHaveLength(2);
    expect($("btn-nueva").hidden).toBe(true);
    expect($("btn-ver").hidden).toBe(true);
    expect($("lineas").innerHTML).toBe("");
    expect($("desglose").innerHTML).toBe("");
    expect($("total").innerHTML).toBe("$0.00");
    expect($("vacia").hidden).toBe(false);
    expect($("tarjetas").innerHTML).not.toContain("Cemento");
  });

  it("también aparece después de tocar Terminar", async () => {
    $("btn-hablar").click();
    await asentar();
    $("btn-terminar").click();
    expect($("btn-nueva").hidden).toBe(false);
  });

  it("si no se puede abrir la sesión, el enlace de la cotización no se pierde", async () => {
    await cotizarYCerrar();
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ mensaje: "Paula está atendiendo a otros clientes" }) });
    $("btn-nueva").click();
    await asentar();
    expect($("mensaje").textContent).toContain("atendiendo");
    expect($("btn-ver").hidden).toBe(false);
    expect($("lineas").innerHTML).toContain("Cemento");
  });
});

describe("T-2.4 el micrófono antes del saludo (CA-03.1, RN-03.4)", () => {
  it("pide el micrófono, después la sesión y al final abre /ws", async () => {
    $("btn-hablar").click();
    await asentar();
    expect(pasos).toEqual(["microfono", "sesion", "ws wss://x/ws?token=t"]);
  });

  it("sesión rechazada: suelta el micrófono y no abre /ws", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ mensaje: "ocupada" }) });
    $("btn-hablar").click();
    await asentar();
    expect(pasos).toEqual(["microfono", "descartar"]);
    expect($("mensaje").textContent).toBe("ocupada");
    expect($("btn-hablar").hidden).toBe(false);
  });

  it("Terminar antes de tener la sesión no abre /ws", async () => {
    $("btn-hablar").click();
    $("btn-terminar").click();
    await asentar();
    expect(pasos).not.toContain("ws wss://x/ws?token=t");
    expect($("btn-nueva").hidden).toBe(false);
  });
});
