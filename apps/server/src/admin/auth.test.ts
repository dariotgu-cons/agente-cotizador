import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { hashPassword, verifyPassword } from "./password.js";

const PASSWORD = "clave-de-prueba-123";
const HASH = await hashPassword(PASSWORD);
const MIN = 60_000;

function setup() {
  const clock = { t: Date.UTC(2026, 11, 13, 12) };
  const app = buildApp({ admin: { passwordHash: HASH, sessionSecret: "secreto-de-prueba", now: () => clock.t } });
  const login = (password: string, ip = "203.0.113.1", xff = ip) =>
    app.inject({ method: "POST", url: "/api/admin/login", headers: { "x-forwarded-for": xff }, payload: { password } });
  const cookieOf = async () => {
    const res = await login(PASSWORD);
    return String(res.headers["set-cookie"]).split(";")[0]!;
  };
  // Ruta protegida que no depende de los módulos de T-3.2/T-3.3: 401 sin sesión, 404 con sesión.
  const probe = (cookie?: string, url = "/api/admin/no-existe") =>
    app.inject({ method: "GET", url, headers: cookie ? { cookie } : {} });
  return { app, clock, login, cookieOf, probe };
}

describe("hash de contraseña (RN-07.1)", () => {
  it("verifica la correcta, rechaza las demás y no guarda la contraseña", async () => {
    expect(HASH).not.toContain(PASSWORD);
    expect(HASH).not.toContain("$"); // seguro de pegar en .env
    expect(await verifyPassword(PASSWORD, HASH)).toBe(true);
    expect(await verifyPassword("otra", HASH)).toBe(false);
    expect(await verifyPassword(PASSWORD, "basura")).toBe(false);
  });
});

describe("sesión del panel (RN-07.2, RN-07.4)", () => {
  it("CA-07.2: /api/admin/productos sin cookie responde 401", async () => {
    const { app } = setup();
    for (const method of ["GET", "POST"] as const) {
      expect((await app.inject({ method, url: "/api/admin/productos" })).statusCode).toBe(401);
    }
  });

  it("toda ruta /api/admin/* responde 401 sin sesión, exista o no", async () => {
    const { app, probe } = setup();
    for (const url of ["/api/admin", "/api/admin/cotizaciones", "/api/admin/productos/CEM-001"]) {
      expect((await probe(undefined, url)).statusCode).toBe(401);
    }
    expect((await app.inject({ method: "POST", url: "/api/admin/logout" })).statusCode).toBe(401);
  });

  it("crea cookie httpOnly, secure y sameSite=strict con vencimiento a las sesion_horas", async () => {
    const { login, cookieOf, probe } = setup();
    const res = await login(PASSWORD);
    expect(res.statusCode).toBe(200);
    const header = String(res.headers["set-cookie"]);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/Secure/);
    expect(header).toMatch(/SameSite=Strict/);
    expect(header).toContain(`Max-Age=${8 * 3600}`);
    expect((await probe(await cookieOf())).statusCode).toBe(404);
  });

  it("la sesión vence a las sesion_horas", async () => {
    const { clock, cookieOf, probe } = setup();
    const cookie = await cookieOf();
    clock.t += 8 * 60 * MIN - 1000;
    expect((await probe(cookie)).statusCode).toBe(404);
    clock.t += 2000;
    expect((await probe(cookie)).statusCode).toBe(401);
  });

  it("rechaza una cookie alterada", async () => {
    const { cookieOf, probe } = setup();
    const cookie = await cookieOf();
    expect((await probe(`${cookie}x`)).statusCode).toBe(401);
    expect((await probe("paula_admin=abc.def")).statusCode).toBe(401);
  });

  it("Salir invalida la sesión y borra la cookie", async () => {
    const { app, cookieOf, probe } = setup();
    const cookie = await cookieOf();
    const res = await app.inject({ method: "POST", url: "/api/admin/logout", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(String(res.headers["set-cookie"])).toContain("Max-Age=0");
    expect((await probe(cookie)).statusCode).toBe(401);
  });

  it("toma los parámetros de la configuración", async () => {
    const app = buildApp({
      admin: {
        passwordHash: HASH,
        sessionSecret: "s",
        getSettings: async () => ({ sesion_horas: 2, max_intentos_login: 1, bloqueo_minutos: 1 }),
      },
    });
    const post = (password: string) => app.inject({ method: "POST", url: "/api/admin/login", payload: { password } });
    expect(String((await post(PASSWORD)).headers["set-cookie"])).toContain("Max-Age=7200");
    expect((await post("mala")).statusCode).toBe(401);
    expect((await post(PASSWORD)).statusCode).toBe(429);
  });

  it("valida el cuerpo del login con 422 y errores por campo", async () => {
    const { app } = setup();
    for (const payload of [{}, { password: "" }, { password: 5 }]) {
      const res = await app.inject({ method: "POST", url: "/api/admin/login", payload });
      expect(res.statusCode).toBe(422);
      expect(res.json().errores.password).toBeTruthy();
    }
  });
});

describe("bloqueo por intentos fallidos (RN-07.3)", () => {
  it("CA-07.1: tras 5 fallos, el sexto se rechaza aunque sea correcto hasta pasados 15 minutos", async () => {
    const { clock, login } = setup();
    for (let i = 0; i < 5; i++) expect((await login("mala")).statusCode).toBe(401);
    const sexto = await login(PASSWORD);
    expect(sexto.statusCode).toBe(429);
    expect(sexto.headers["set-cookie"]).toBeUndefined();
    clock.t += 15 * MIN - 1000;
    expect((await login(PASSWORD)).statusCode).toBe(429);
    clock.t += 2000;
    expect((await login(PASSWORD)).statusCode).toBe(200);
  });

  it("el bloqueo es por IP", async () => {
    const { login } = setup();
    for (let i = 0; i < 5; i++) await login("mala");
    expect((await login(PASSWORD, "198.51.100.7")).statusCode).toBe(200);
  });

  it("no se evade inventando X-Forwarded-For: cuenta la IP que agrega el proxy", async () => {
    const { login } = setup();
    for (let i = 0; i < 5; i++) await login("mala", "203.0.113.1", `10.0.0.${i}, 203.0.113.1`);
    expect((await login(PASSWORD, "203.0.113.1", "10.9.9.9, 203.0.113.1")).statusCode).toBe(429);
  });

  it("intentos simultáneos no superan el límite", async () => {
    const { login } = setup();
    const res = await Promise.all(Array.from({ length: 12 }, () => login("mala")));
    expect(res.filter((r) => r.statusCode === 401)).toHaveLength(5);
    expect(res.filter((r) => r.statusCode === 429)).toHaveLength(7);
  });

  it("un ingreso correcto reinicia el contador", async () => {
    const { login } = setup();
    for (let i = 0; i < 4; i++) await login("mala");
    expect((await login(PASSWORD)).statusCode).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login("mala")).statusCode).toBe(401);
    expect((await login(PASSWORD)).statusCode).toBe(200);
  });
});
