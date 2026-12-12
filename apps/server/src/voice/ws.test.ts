import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { LIMIT_MESSAGE } from "./protocol.js";

let app: ReturnType<typeof buildApp>;
afterEach(async () => {
  await app?.close();
});

async function start() {
  app = buildApp();
  await app.ready();
  const addr = await app.listen({ port: 0, host: "127.0.0.1" });
  return addr.replace("http", "ws");
}

describe("POST /session y /ws (RN-03.13)", () => {
  it("entrega token corto", async () => {
    app = buildApp();
    const res = await app.inject({ method: "POST", url: "/session" });
    expect(res.statusCode).toBe(200);
    expect(res.json().token).toMatch(/^[\w-]{10,20}$/);
  });

  it("CA-03.7: la sexta sesión en una hora desde la misma IP se rechaza", async () => {
    app = buildApp({ getLimits: () => ({ sesiones_por_ip_hora: 5, sesiones_simultaneas: 99 }) });
    for (let i = 0; i < 5; i++) {
      expect((await app.inject({ method: "POST", url: "/session" })).statusCode).toBe(200);
    }
    const res = await app.inject({ method: "POST", url: "/session" });
    expect(res.statusCode).toBe(429);
    expect(res.json().mensaje).toBe(LIMIT_MESSAGE);
  });

  it("RN-03.13: detrás de un proxy cuenta por la IP de X-Forwarded-For, no por la del proxy", async () => {
    app = buildApp({ getLimits: () => ({ sesiones_por_ip_hora: 1, sesiones_simultaneas: 99 }) });
    const post = (ip: string) =>
      app.inject({ method: "POST", url: "/session", headers: { "x-forwarded-for": ip } });
    expect((await post("203.0.113.1")).statusCode).toBe(200);
    expect((await post("203.0.113.2")).statusCode).toBe(200);
    expect((await post("203.0.113.1")).statusCode).toBe(429);
  });

  it("rechaza al exceder sesiones simultáneas", async () => {
    app = buildApp({ getLimits: () => ({ sesiones_por_ip_hora: 99, sesiones_simultaneas: 1 }) });
    expect((await app.inject({ method: "POST", url: "/session" })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/session" })).statusCode).toBe(429);
  });

  it("/ws rechaza sin token o con token inválido", async () => {
    const base = await start();
    for (const q of ["", "?token=nope"]) {
      const ws = new WebSocket(`${base}/ws${q}`);
      const ok = await new Promise<boolean>((r) => {
        ws.onopen = () => r(true);
        ws.onerror = () => r(false);
      });
      expect(ok).toBe(false);
    }
  });

  it("/ws acepta token válido una sola vez y envía ready", async () => {
    const base = await start();
    const { token } = (await app.inject({ method: "POST", url: "/session" })).json();
    const ws = new WebSocket(`${base}/ws?token=${token}`);
    const msg = await new Promise<string>((r) => (ws.onmessage = (e) => r(String(e.data))));
    expect(JSON.parse(msg)).toEqual({ type: "ready", modo_microfono: "continua" });
    const ws2 = new WebSocket(`${base}/ws?token=${token}`);
    const ok = await new Promise<boolean>((r) => {
      ws2.onopen = () => r(true);
      ws2.onerror = () => r(false);
    });
    expect(ok).toBe(false);
    ws.close();
  });
});

describe("protocolo /ws (RN-03.20, RN-03.24)", () => {
  async function conectar(opts: Parameters<typeof buildApp>[0]) {
    app = buildApp(opts);
    await app.ready();
    const base = (await app.listen({ port: 0, host: "127.0.0.1" })).replace("http", "ws");
    const { token } = (await app.inject({ method: "POST", url: "/session" })).json();
    const ws = new WebSocket(`${base}/ws?token=${token}`);
    const ready = await new Promise<string>((r) => (ws.onmessage = (e) => r(String(e.data))));
    return { ws, ready: JSON.parse(ready) as unknown };
  }

  it("ready incluye el modo_microfono de la configuración", async () => {
    const { ws, ready } = await conectar({ getModoMicrofono: async () => "presionar" });
    expect(ready).toEqual({ type: "ready", modo_microfono: "presionar" });
    ws.close();
  });

  it("si falla la lectura de configuración usa continua (DEC-40)", async () => {
    const { ws, ready } = await conectar({
      getModoMicrofono: async () => {
        throw new Error("sin base");
      },
    });
    expect(ready).toEqual({ type: "ready", modo_microfono: "continua" });
    ws.close();
  });

  it("entrega audio_end y texto al puente; texto vacío es inválido", async () => {
    const recibidos: unknown[] = [];
    const { ws } = await conectar({
      createBridge: () => ({ onClientMessage: (m) => void recibidos.push(m), close: () => undefined }),
    });
    ws.send(JSON.stringify({ type: "audio_end" }));
    ws.send(JSON.stringify({ type: "texto", texto: "  hola  " }));
    ws.send(JSON.stringify({ type: "texto", texto: "   " }));
    const code = await new Promise<number>((r) => (ws.onclose = (e) => r(e.code)));
    expect(recibidos).toEqual([{ type: "audio_end" }, { type: "texto", texto: "hola" }]);
    expect(code).toBe(4400);
  });
});
