// Cotizaciones del panel (T-3.5): RN-07.12 a RN-07.14, CA-07.9. El repositorio en memoria recibe lo que
// guardan las tools reales de Paula, para comparar el panel con lo que ella emitió.
import { describe, expect, it } from "vitest";
import {
  agregarItem, finalizarCotizacion, registrarCliente,
  type Borrador, type CotizacionDeps, type CotizacionRepo, type ProductoCatalogo,
} from "@paula/agent";
import type { CotizacionAdminDetalle, CotizacionesAdminRepo } from "@paula/db";
import { hashPassword } from "../../admin/password.js";
import { buildApp } from "../../app.js";
import type { Config } from "../../config.js";

const PASSWORD = "clave-de-prueba-123";
const HASH = await hashPassword(PASSWORD);
const BASE = "http://x.test";

const catalogo: ProductoCatalogo[] = [
  {
    sku: "CEM-001", nombre: "Cemento gris 42.5 kg", descripcion: null, categoria: "Cemento y concreto", unidad: "saco",
    precio_base: "9.75", cantidad_minima: "1.00", multiplo: "1.00", permite_decimal: false,
    sinonimos: ["cemento"], activo: true, imagen_url: null, existencia: "35.00", existencia_minima: "10.00",
  },
];

class MemoriaRepo implements CotizacionesAdminRepo {
  cotizaciones: CotizacionAdminDetalle[] = [];

  async listar() {
    return [...this.cotizaciones]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map(({ lineas, mensajes, subtotal_neto, iva, iva_pct, impuesto_nombre, token_publico, ...c }) => ({
        ...c,
        sujeto_disponibilidad: lineas.some((l) => l.sujeto_disponibilidad),
      }));
  }
  async obtener(folio: string) {
    const c = this.cotizaciones.find((x) => x.folio === folio);
    return c ? structuredClone(c) : null;
  }
  async aceptar(folio: string, hoy: string) {
    const c = this.cotizaciones.find((x) => x.folio === folio);
    if (!c || c.estado !== "enviada" || (c.vigente_hasta && c.vigente_hasta < hoy)) return false;
    c.estado = "aceptada";
    return true;
  }
}

/** Una conversación de Paula cuya cotización finalizada queda en el repo del panel. */
async function cotizarConPaula(repo: MemoriaRepo, cliente: { nombre: string; empresa?: string }, cantidad = 10) {
  let borrador: Borrador = { lineas: [], cliente_id: null };
  let datos = { nombre: "", empresa: null as string | null };
  const cotizaciones: CotizacionRepo = {
    obtenerBorrador: async () => borrador,
    guardarLineas: async (_c, lineas) => void (borrador = { ...borrador, lineas }),
    registrarCliente: async (_c, nombre, empresa) => {
      datos = { nombre, empresa };
      borrador = { ...borrador, cliente_id: "cli" };
      return "cli";
    },
    guardarCorreo: async () => {},
    finalizar: async (_c, d) => {
      const folio = `COT-2026-${String(repo.cotizaciones.length + 1).padStart(4, "0")}`;
      repo.cotizaciones.push({
        folio,
        fecha: `2026-12-13T10:0${repo.cotizaciones.length}:00.000Z`,
        cliente: datos.nombre,
        empresa: datos.empresa,
        estado: "enviada",
        iva_pct: "0.1300",
        moneda: "USD",
        impuesto_nombre: "IVA",
        ...d,
        lineas: borrador.lineas.map((l) => ({
          sku: l.sku, nombre: l.nombre, unidad: l.unidad, cantidad: l.cantidad.toFixed(2),
          precio_unitario: l.precio_unitario, bruto: d.subtotal_neto, pct_descuento: "0.0000", descuento: "0.00",
          neto: d.subtotal_neto, sujeto_disponibilidad: l.sujeto_disponibilidad,
        })),
        mensajes: [{ rol: "cliente", contenido: "Necesito cemento", fecha: "2026-12-13T09:59:00.000Z" }],
      });
      return { folio };
    },
    marcarEscalada: async () => {},
  };
  const deps: CotizacionDeps = {
    conversacionId: "c1",
    catalogo: { listarActivos: async () => catalogo },
    cotizaciones,
    reglas: async () => [],
    config: { iva_pct: "0.13", max_lineas: 20, max_alternativas_agotado: 2, vigencia_dias: 15, public_base_url: BASE },
    hoy: () => "2026-12-13",
  };
  await agregarItem(deps, { sku: "CEM-001", cantidad, aceptar_sujeto_disponibilidad: true });
  await registrarCliente(deps, cliente);
  const r = await finalizarCotizacion(deps);
  if (!r.finalizada) throw new Error(r.motivo);
  return r;
}

async function setup(hoy = "2026-12-13") {
  const repo = new MemoriaRepo();
  const reloj = { hoy };
  const app = buildApp({
    admin: {
      passwordHash: HASH,
      sessionSecret: "secreto-de-prueba",
      cotizaciones: repo,
      hoy: () => reloj.hoy,
      config: { PUBLIC_BASE_URL: `${BASE}/` } as Config,
    },
  });
  const login = await app.inject({ method: "POST", url: "/api/admin/login", payload: { password: PASSWORD } });
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const call = (method: "GET" | "PATCH", url: string, payload?: object) =>
    app.inject({ method, url: `/api/admin/cotizaciones${url}`, headers: { cookie }, ...(payload ? { payload } : {}) });
  return { repo, app, call, reloj };
}

describe("sesión (RN-07.4)", () => {
  it("todas las rutas de cotizaciones responden 401 sin cookie", async () => {
    const { app, repo } = await setup();
    const { folio } = await cotizarConPaula(repo, { nombre: "Ana" });
    for (const [method, url] of [["GET", ""], ["GET", `/${folio}`], ["PATCH", `/${folio}`]] as const) {
      const res = await app.inject({ method, url: `/api/admin/cotizaciones${url}`, payload: { estado: "aceptada" } });
      expect(res.statusCode).toBe(401);
    }
    expect(repo.cotizaciones[0]!.estado).toBe("enviada");
  });
});

describe("lista (RN-07.12)", () => {
  it("CA-07.9 la cotización finalizada por Paula aparece con su folio, cliente y total", async () => {
    const { repo, call } = await setup();
    const emitida = await cotizarConPaula(repo, { nombre: "Ana López", empresa: "Constructora Sol" });
    const { cotizaciones, nombre_empresa } = (await call("GET", "")).json();
    expect(nombre_empresa).toBe("Materiales Horizonte");
    expect(cotizaciones).toEqual([
      {
        folio: emitida.folio,
        fecha: "2026-12-13T10:00:00.000Z",
        cliente: "Ana López",
        empresa: "Constructora Sol",
        total: emitida.total,
        estado: "enviada",
        moneda: "USD",
        vigente_hasta: "2026-12-28",
        sujeto_disponibilidad: false,
      },
    ]);
    expect(emitida.total).toBe("110.18");
  });

  it("de la más reciente a la más antigua y marca las líneas sujetas a disponibilidad", async () => {
    const { repo, call } = await setup();
    await cotizarConPaula(repo, { nombre: "Ana" });
    await cotizarConPaula(repo, { nombre: "Beto" }, 100);
    const { cotizaciones } = (await call("GET", "")).json();
    expect(cotizaciones.map((c: { cliente: string; sujeto_disponibilidad: boolean }) => [c.cliente, c.sujeto_disponibilidad]))
      .toEqual([["Beto", true], ["Ana", false]]);
  });

  it("filtra por el estado efectivo: vencida solo por fecha (RN-07.14)", async () => {
    const { repo, call, reloj } = await setup();
    await cotizarConPaula(repo, { nombre: "Ana" });
    const estados = async (qs: string) =>
      (await call("GET", qs)).json().cotizaciones.map((c: { estado: string }) => c.estado);
    expect(await estados("?estado=enviada")).toEqual(["enviada"]);
    expect(await estados("?estado=vencida")).toEqual([]);
    reloj.hoy = "2026-12-28"; // último día vigente
    expect(await estados("")).toEqual(["enviada"]);
    reloj.hoy = "2026-12-29";
    expect(await estados("?estado=vencida")).toEqual(["vencida"]);
    expect(await estados("?estado=enviada")).toEqual([]);
    expect(await estados("?estado=")).toEqual(["vencida"]);
    expect((await call("GET", "?estado=borrador")).statusCode).toBe(422);
  });
});

describe("detalle (RN-07.13)", () => {
  it("líneas, montos, transcripción y enlace a la página pública", async () => {
    const { repo, call } = await setup();
    const emitida = await cotizarConPaula(repo, { nombre: "Ana" });
    const { cotizacion } = (await call("GET", `/${emitida.folio}`)).json();
    expect(cotizacion).toMatchObject({
      folio: emitida.folio,
      cliente: "Ana",
      estado: "enviada",
      subtotal_neto: "97.50",
      iva: "12.68",
      total: emitida.total,
      url_publica: emitida.url,
      lineas: [{ sku: "CEM-001", cantidad: "10.00", precio_unitario: "9.75", neto: "97.50" }],
      mensajes: [{ rol: "cliente", contenido: "Necesito cemento" }],
    });
    expect(cotizacion).not.toHaveProperty("token_publico");
  });

  it("404 si el folio no existe o no tiene formato", async () => {
    const { call } = await setup();
    for (const url of ["/COT-2026-0099", "/abc"]) {
      expect((await call("GET", url)).statusCode).toBe(404);
      expect((await call("PATCH", url, { estado: "aceptada" })).statusCode).toBe(404);
    }
  });
});

describe("marcar aceptada (RN-07.14)", () => {
  it("cambia a aceptada y se puede repetir mientras esté vigente", async () => {
    const { repo, call, reloj } = await setup();
    const { folio } = await cotizarConPaula(repo, { nombre: "Ana" });
    for (let i = 0; i < 2; i++) {
      const res = await call("PATCH", `/${folio}`, { estado: "aceptada" });
      expect(res.statusCode).toBe(200);
      expect(res.json().cotizacion.estado).toBe("aceptada");
    }
    reloj.hoy = "2026-12-28"; // último día vigente
    expect((await call("GET", `/${folio}`)).json().cotizacion.estado).toBe("aceptada");
  });

  it("DEC-50 una aceptada pasa a vencida tras vigente_hasta, en detalle y filtros", async () => {
    const { repo, call, reloj } = await setup();
    const { folio } = await cotizarConPaula(repo, { nombre: "Ana" });
    await call("PATCH", `/${folio}`, { estado: "aceptada" });
    reloj.hoy = "2026-12-29";
    const estados = async (qs: string) =>
      (await call("GET", qs)).json().cotizaciones.map((c: { estado: string }) => c.estado);
    expect((await call("GET", `/${folio}`)).json().cotizacion.estado).toBe("vencida");
    expect(await estados("?estado=vencida")).toEqual(["vencida"]);
    expect(await estados("?estado=aceptada")).toEqual([]);
    expect((await call("PATCH", `/${folio}`, { estado: "aceptada" })).statusCode).toBe(422);
  });

  it("solo admite aceptada: vencida no se asigna a mano ni se cambian otros campos", async () => {
    const { repo, call } = await setup();
    const { folio } = await cotizarConPaula(repo, { nombre: "Ana" });
    for (const body of [{ estado: "vencida" }, { estado: "enviada" }, {}, { estado: "aceptada", total: "1.00" }]) {
      expect((await call("PATCH", `/${folio}`, body)).statusCode).toBe(422);
    }
    expect(repo.cotizaciones[0]!.estado).toBe("enviada");
  });

  it("una cotización vencida no se puede aceptar", async () => {
    const { repo, call, reloj } = await setup();
    const { folio } = await cotizarConPaula(repo, { nombre: "Ana" });
    reloj.hoy = "2026-12-29";
    const res = await call("PATCH", `/${folio}`, { estado: "aceptada" });
    expect(res.statusCode).toBe(422);
    expect(res.json().errores.estado).toMatch(/venció/);
    expect(repo.cotizaciones[0]!.estado).toBe("enviada");
  });
});
