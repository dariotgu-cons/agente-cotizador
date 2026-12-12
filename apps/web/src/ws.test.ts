import { describe, expect, it, vi } from "vitest";
import { VoiceClient, type ServerEvent } from "./ws.js";

const cliente = (eventos: ServerEvent[]) => new VoiceClient({ url: "ws://x", onEvent: (e) => eventos.push(e) });

/** Socket abierto de mentira para observar lo que sale. */
function conSocket(c: VoiceClient): string[] {
  const enviados: string[] = [];
  vi.stubGlobal("WebSocket", { OPEN: 1 });
  Object.assign(c as unknown as { socket: unknown }, { socket: { readyState: 1, send: (m: string) => enviados.push(m) } });
  return enviados;
}

describe("estado 'Paula está hablando'", () => {
  it("los eventos audio llegan a la interfaz", () => {
    const eventos: ServerEvent[] = [];
    cliente(eventos).handleEvent(JSON.stringify({ type: "audio", data: "AAAA" }));
    expect(eventos.map((e) => e.type)).toEqual(["audio"]);
  });
});

describe("RN-03.24 mensaje escrito", () => {
  it("antes de `ready` no envía", () => {
    const c = cliente([]);
    const enviados = conSocket(c);
    expect(c.sendTexto("hola")).toBe(false);
    expect(enviados).toEqual([]);
  });

  it("CA-03.16: envía {type:'texto'} por la misma sesión y no lo pinta por su cuenta", () => {
    const eventos: ServerEvent[] = [];
    const c = cliente(eventos);
    const enviados = conSocket(c);
    c.handleEvent(JSON.stringify({ type: "ready" }));
    expect(c.sendTexto("  20 sacos de cemento  ")).toBe(true);
    expect(c.sendTexto("   ")).toBe(false);
    expect(c.sendTexto("a".repeat(2001))).toBe(false);
    expect(enviados.map((m) => JSON.parse(m) as unknown)).toEqual([{ type: "texto", texto: "20 sacos de cemento" }]);
    expect(eventos.map((e) => e.type)).toEqual(["ready"]);
    c.handleEvent(JSON.stringify({ type: "error" })); // cancela el temporizador de "procesando"
  });
});
