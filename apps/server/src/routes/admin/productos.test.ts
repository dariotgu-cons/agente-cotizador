// Pruebas de la API de productos, tramos e inventario (T-3.2). El repositorio en memoria es la misma
// fuente que leen las tools de Paula, para comprobar que un cambio del panel se ve de inmediato.
import { describe, expect, it } from "vitest";
import {
  agregarItem, buscarProductos, verCotizacion,
  type Borrador, type CotizacionDeps, type CotizacionRepo, type ProductoCatalogo, type ReglaPrecio,
} from "@paula/agent";
import { hashPassword } from "../../admin/password.js";
import type { Movimiento, ProductoAdmin, ProductosAdminRepo, Tramo } from "@paula/db";
import { buildApp } from "../../app.js";

const PASSWORD = "clave-de-prueba-123";
const HASH = await hashPassword(PASSWORD);

const producto = (sku: string, extra: Partial<ProductoAdmin> = {}): ProductoAdmin => ({
  sku, nombre: "Cemento gris 42.5 kg", descripcion: null, categoria: "Cemento y concreto", unidad: "saco",
  precio_base: "9.75", cantidad_minima: "1.00", multiplo: "1.00", permite_decimal: false,
  sinonimos: ["cemento"], atributos: {}, codigos: [], activo: true, imagen_url: null, existencia: "35.00", existencia_minima: "10.00", ...extra,
});

class MemoriaRepo implements ProductosAdminRepo {
  productos = new Map<string, ProductoAdmin>();
  reglas = new Map<string, Tramo[]>();
  movimientos = new Map<string, Movimiento[]>();

  constructor(iniciales: ProductoAdmin[]) {
    for (const p of iniciales) this.productos.set(p.sku, p);
  }
  async listar() { return [...this.productos.values()].map((p) => ({ ...p })); }
  async obtener(sku: string) {
    const p = this.productos.get(sku);
    return p ? { ...p } : null;
  }
  async crear(p: Omit<ProductoAdmin, "imagen_url">) {
    if (this.productos.has(p.sku)) return null;
    this.productos.set(p.sku, { ...p, imagen_url: null });
    return this.obtener(p.sku);
  }
  async actualizar(sku: string, cambios: Partial<ProductoAdmin>) {
    const p = this.productos.get(sku);
    if (!p) return null;
    this.productos.set(sku, { ...p, ...cambios });
    return this.obtener(sku);
  }
  async tramos(sku: string) { return this.reglas.get(sku) ?? []; }
  async reemplazarTramos(sku: string, tramos: Tramo[]) {
    if (!this.productos.has(sku)) return false;
    this.reglas.set(sku, tramos);
    return true;
  }
  async historial(sku: string) { return [...(this.movimientos.get(sku) ?? [])].reverse(); }
  async ajustar(sku: string, motivo: string, calcular: (actual: string) => string | null) {
    const p = this.productos.get(sku);
    if (!p) return "no_encontrado" as const;
    const nueva = calcular(p.existencia);
    if (nueva === null) return "rechazado" as const;
    const movimiento: Movimiento = {
      fecha: new Date().toISOString(), existencia_anterior: p.existencia, existencia_nueva: nueva, motivo, origen: "panel",
    };
    this.movimientos.set(sku, [...(this.movimientos.get(sku) ?? []), movimiento]);
    p.existencia = nueva;
    return { producto: { ...p }, movimiento };
  }
  async unidadesPermitidas() { return ["unidad", "saco", "metro", "m²", "m³", "galón", "caja"]; }

  // Lo que ve Paula.
  async listarActivos(): Promise<ProductoCatalogo[]> { return (await this.listar()).filter((p) => p.activo); }
  reglasPrecio(): ReglaPrecio[] {
    return [...this.reglas].flatMap(([sku, ts]) =>
      ts.map((t) => ({ ...t, sku, tipo: "volumen" as const, cantidad_min: Number(t.cantidad_min) })));
  }
}

function paula(repo: MemoriaRepo): CotizacionDeps {
  const borradores = new Map<string, Borrador>();
  const cotizaciones = {
    obtenerBorrador: async (c: string) => borradores.get(c) ?? null,
    guardarLineas: async (c: string, lineas: Borrador["lineas"]) => void borradores.set(c, { lineas, cliente_id: null }),
  } as unknown as CotizacionRepo;
  return {
    conversacionId: "c1",
    catalogo: repo,
    cotizaciones,
    reglas: async () => repo.reglasPrecio(),
    config: { iva_pct: "0.13", max_lineas: 20, max_alternativas_agotado: 2, vigencia_dias: 15, public_base_url: "http://x.test" },
    hoy: () => "2026-12-13",
  };
}

const buscar = async (repo: MemoriaRepo, consulta: string) =>
  (await buscarProductos({ productos: repo, maxResultados: 5 }, { consulta })).resultados;

async function setup(iniciales = [producto("CEM-001"), producto("BLO-001", {
  nombre: "Bloque de concreto 15 cm", categoria: "Bloques", unidad: "unidad", precio_base: "0.85",
  sinonimos: ["block"], existencia: "0.00",
})]) {
  const repo = new MemoriaRepo(iniciales);
  const app = buildApp({ admin: { passwordHash: HASH, sessionSecret: "secreto-de-prueba", productos: repo } });
  const login = await app.inject({ method: "POST", url: "/api/admin/login", payload: { password: PASSWORD } });
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const call = (method: "GET" | "POST" | "PATCH" | "PUT", url: string, payload?: object) =>
    app.inject({ method, url: `/api/admin/productos${url}`, headers: { cookie }, ...(payload ? { payload } : {}) });
  return { repo, app, call };
}

const ALTA = {
  sku: "AGR-009", nombre: "Piedra triturada 3/4", categoria: "Agregados", unidad: "m³", precio_base: "32.50",
  permite_decimal: true, sinonimos: ["grava", "piedrín"], existencia: "12",
};

describe("sesión (RN-07.4)", () => {
  it("todas las rutas de productos responden 401 sin cookie", async () => {
    const { app, repo } = await setup();
    const rutas = [
      ["GET", ""], ["POST", ""], ["GET", "/CEM-001"], ["PATCH", "/CEM-001"], ["PUT", "/CEM-001/tramos"],
      ["POST", "/CEM-001/ajustes"],
    ] as const;
    for (const [method, url] of rutas) {
      const res = await app.inject({ method, url: `/api/admin/productos${url}`, payload: {} });
      expect(res.statusCode).toBe(401);
    }
    expect((await repo.obtener("CEM-001"))!.precio_base).toBe("9.75");
  });
});

describe("lista y detalle (RN-07.5, RN-07.11)", () => {
  const skus = async (call: Awaited<ReturnType<typeof setup>>["call"], qs: string) =>
    (await call("GET", qs)).json().productos.map((p: { sku: string }) => p.sku);

  it("busca por SKU o nombre y filtra por categoría, estado y activo", async () => {
    const { call, repo } = await setup();
    repo.productos.set("CEM-002", producto("CEM-002", { nombre: "Cemento blanco", activo: false, existencia: "4.00" }));
    expect(await skus(call, "")).toEqual(["BLO-001", "CEM-001", "CEM-002"]);
    expect(await skus(call, "?q=cem-00")).toEqual(["CEM-001", "CEM-002"]);
    expect(await skus(call, "?q=BLOQUE")).toEqual(["BLO-001"]);
    expect(await skus(call, "?categoria=Bloques")).toEqual(["BLO-001"]);
    expect(await skus(call, "?estado=agotado")).toEqual(["BLO-001"]);
    expect(await skus(call, "?estado=bajo")).toEqual(["CEM-002"]);
    expect(await skus(call, "?activo=false")).toEqual(["CEM-002"]);
    expect(await skus(call, "?q=&categoria=&estado=&activo=")).toHaveLength(3);
    const body = (await call("GET", "")).json();
    expect(body.productos[1]).toMatchObject({
      sku: "CEM-001", nombre: "Cemento gris 42.5 kg", categoria: "Cemento y concreto", unidad: "saco",
      precio_base: "9.75", existencia: "35.00", estado: "disponible", activo: true, sinonimos: ["cemento"],
    });
    expect(body.categorias).toEqual(["Bloques", "Cemento y concreto"]);
    expect(body.unidades).toContain("saco");
    expect(body.nombre_empresa).toBe("Materiales Horizonte"); // RN-07.16
    expect((await call("GET", "?estado=otro")).statusCode).toBe(422);
  });

  it("el detalle trae tramos e historial; un SKU inexistente es 404", async () => {
    const { call } = await setup();
    const res = (await call("GET", "/CEM-001")).json();
    expect(res).toMatchObject({ producto: { sku: "CEM-001", estado: "disponible" }, tramos: [], historial: [] });
    expect((await call("GET", "/XXX-999")).statusCode).toBe(404);
    expect((await call("PATCH", "/XXX-999", { nombre: "x" })).statusCode).toBe(404);
    expect((await call("PUT", "/XXX-999/tramos", { tramos: [] })).statusCode).toBe(404);
    expect((await call("POST", "/XXX-999/ajustes", { modo: "sumar", cantidad: 1, motivo: "x" })).statusCode).toBe(404);
  });
});

describe("alta (RN-07.6)", () => {
  it("crea con valores por defecto, sinónimos (DEC-35) y Paula lo encuentra", async () => {
    const { call, repo } = await setup();
    const res = await call("POST", "", ALTA);
    expect(res.statusCode).toBe(201);
    expect(res.json().producto).toMatchObject({
      sku: "AGR-009", precio_base: "32.50", cantidad_minima: "1.00", multiplo: "1.00", existencia: "12.00",
      existencia_minima: "10.00", activo: true, sinonimos: ["grava", "piedrín"],
    });
    expect(res.json().avisos).toEqual({});
    expect((await buscar(repo, "piedrin"))[0]).toMatchObject({ sku: "AGR-009", coincidio_sinonimo: "piedrín" });
  });

  it("sin sinónimos guarda y avisa, no bloquea", async () => {
    const { call } = await setup();
    const res = await call("POST", "", { ...ALTA, sinonimos: [] });
    expect(res.statusCode).toBe(201);
    expect(res.json().avisos.sinonimos).toBeTruthy();
  });

  it("CA-07.3: SKU repetido o con formato inválido se rechaza con mensaje junto al campo", async () => {
    const { call, repo } = await setup();
    for (const sku of ["CEM-001", "cem-002", "CEM002", "CEMENTO-1", ""]) {
      const res = await call("POST", "", { ...ALTA, sku });
      expect(res.statusCode).toBe(422);
      expect(res.json().errores.sku).toBeTruthy();
    }
    expect(repo.productos.size).toBe(2);
    expect((await repo.obtener("CEM-001"))!.nombre).toBe("Cemento gris 42.5 kg");
  });

  it("valida precio, unidad, cantidades y existencia", async () => {
    const { call } = await setup();
    const malos = [
      ["precio_base", "0"], ["precio_base", "-1"], ["precio_base", "9.755"], ["precio_base", "abc"],
      ["unidad", "costal"], ["cantidad_minima", "0"], ["multiplo", "0"], ["existencia", "-1"],
      ["existencia_minima", "-1"], ["nombre", "  "], ["categoria", ""],
    ] as const;
    for (const [campo, valor] of malos) {
      const res = await call("POST", "", { ...ALTA, [campo]: valor });
      expect(res.statusCode, `${campo}=${valor}`).toBe(422);
      expect(res.json().errores[campo], `${campo}=${valor}`).toBeTruthy();
    }
    const vacio = await call("POST", "", {});
    expect(Object.keys(vacio.json().errores)).toEqual(expect.arrayContaining(["sku", "nombre", "categoria", "unidad", "precio_base"]));
  });
});

describe("edición (RN-07.7, RN-07.8, DEC-35)", () => {
  it("CA-07.4: un precio nuevo se ve en la siguiente búsqueda de Paula, sin reiniciar", async () => {
    const { call, repo } = await setup();
    expect((await buscar(repo, "cemento"))[0]!.precio_unitario).toBe("9.75");
    const res = await call("PATCH", "/CEM-001", { precio_base: 10.25 });
    expect(res.statusCode).toBe(200);
    expect(res.json().producto.precio_base).toBe("10.25");
    expect((await buscar(repo, "cemento"))[0]!.precio_unitario).toBe("10.25");
  });

  it("CA-07.5: la línea ya agregada a un borrador conserva su precio", async () => {
    const { call, repo } = await setup();
    const deps = paula(repo);
    await agregarItem(deps, { sku: "CEM-001", cantidad: 10 });
    await call("PATCH", "/CEM-001", { precio_base: "10.25" });
    expect((await verCotizacion(deps)).lineas[0]!.precio_unitario).toBe("9.75");
  });

  it("CA-07.6: desactivado no aparece para Paula, sigue en el panel y en cotizaciones anteriores", async () => {
    const { call, repo } = await setup();
    const deps = paula(repo);
    await agregarItem(deps, { sku: "CEM-001", cantidad: 10 });
    expect((await call("PATCH", "/CEM-001", { activo: false })).statusCode).toBe(200);
    expect(await buscar(repo, "cemento")).toEqual([]);
    expect((await call("GET", "?q=CEM-001")).json().productos[0]).toMatchObject({ sku: "CEM-001", activo: false });
    expect((await verCotizacion(deps)).lineas[0]).toMatchObject({ sku: "CEM-001", precio_unitario: "9.75" });
  });

  it("edita los sinónimos y la búsqueda los usa", async () => {
    const { call, repo } = await setup();
    const res = await call("PATCH", "/CEM-001", { sinonimos: ["  bolsa gris ", "Bolsa Gris", ""] });
    expect(res.json().producto.sinonimos).toEqual(["bolsa gris"]);
    expect((await buscar(repo, "bolsa gris"))[0]!.sku).toBe("CEM-001");
  });

  it("no permite cambiar SKU, existencia ni imagen, y no toca los demás campos", async () => {
    const { call, repo } = await setup();
    for (const [campo, valor] of [["sku", "CEM-009"], ["existencia", "999"], ["imagen_url", "x"]] as const) {
      const res = await call("PATCH", "/CEM-001", { [campo]: valor, nombre: "Otro" });
      expect(res.statusCode).toBe(422);
      expect(res.json().errores[campo]).toBeTruthy();
    }
    expect(await repo.obtener("CEM-001")).toEqual(producto("CEM-001"));
    // El formulario puede reenviar el SKU sin cambios.
    expect((await call("PATCH", "/CEM-001", { sku: "CEM-001", nombre: "Otro" })).statusCode).toBe(200);
    expect(await repo.obtener("CEM-001")).toEqual(producto("CEM-001", { nombre: "Otro" }));
    expect((await call("PATCH", "/CEM-001", { precio_base: "0" })).statusCode).toBe(422);
    expect((await call("PATCH", "/CEM-001", { unidad: "costal" })).statusCode).toBe(422);
  });
});

describe("tramos de volumen (RN-07.9)", () => {
  it("reemplaza la lista y Paula aplica el descuento", async () => {
    const { call, repo } = await setup();
    const res = await call("PUT", "/CEM-001/tramos", {
      tramos: [{ cantidad_min: 100, porcentaje: "8" }, { cantidad_min: "20", porcentaje: 5, vigente_hasta: "2026-12-31" }],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().tramos).toEqual([
      { cantidad_min: "20.00", porcentaje: "5.00", activa: true, vigente_desde: null, vigente_hasta: "2026-12-31" },
      { cantidad_min: "100.00", porcentaje: "8.00", activa: true, vigente_desde: null, vigente_hasta: null },
    ]);
    expect(repo.reglas.get("CEM-001")!.map((t) => t.pct)).toEqual(["0.0500", "0.0800"]);
    expect((await call("GET", "/CEM-001")).json().tramos).toEqual(res.json().tramos);
    const linea = await agregarItem(paula(repo), { sku: "CEM-001", cantidad: 20 });
    expect(linea).toMatchObject({ linea: { pct_descuento: "0.05" } });
    expect((await call("PUT", "/CEM-001/tramos", { tramos: [] })).json().tramos).toEqual([]);
  });

  it("CA-07.7: dos tramos con la misma cantidad_min se rechazan", async () => {
    const { call, repo } = await setup();
    const res = await call("PUT", "/CEM-001/tramos", {
      tramos: [{ cantidad_min: "20", porcentaje: "5" }, { cantidad_min: "20.00", porcentaje: "8" }],
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().errores["tramos.1.cantidad_min"]).toBeTruthy();
    expect(repo.reglas.has("CEM-001")).toBe(false);
  });

  it("porcentaje entre 0.01 y 50, cantidad mayor que 0 y vigencia coherente", async () => {
    const { call } = await setup();
    const put = (t: object) => call("PUT", "/CEM-001/tramos", { tramos: [{ cantidad_min: "10", porcentaje: "5", ...t }] });
    for (const porcentaje of ["0.01", "50"]) expect((await put({ porcentaje })).statusCode).toBe(200);
    for (const [campo, t] of [
      ["porcentaje", { porcentaje: "0" }], ["porcentaje", { porcentaje: "50.01" }], ["porcentaje", { porcentaje: "1.005" }],
      ["cantidad_min", { cantidad_min: "0" }], ["vigente_desde", { vigente_desde: "2026-13-01" }],
      ["vigente_hasta", { vigente_desde: "2026-12-31", vigente_hasta: "2026-12-01" }],
    ] as const) {
      const res = await put(t);
      expect(res.statusCode, JSON.stringify(t)).toBe(422);
      expect(res.json().errores[`tramos.0.${campo}`], JSON.stringify(t)).toBeTruthy();
    }
  });
});

describe("ajustes de inventario (RN-07.10, RN-07.11, RN-06.9)", () => {
  it("CA-06.7: de 35 a 60 queda el movimiento, el panel muestra 60 y 50 ya no excede", async () => {
    const { call, repo } = await setup();
    expect(await agregarItem(paula(repo), { sku: "CEM-001", cantidad: 50 })).toMatchObject({ motivo: "excede_existencia" });
    const res = await call("POST", "/CEM-001/ajustes", { modo: "fijar", cantidad: 60, motivo: "Compra a proveedor" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      producto: { existencia: "60.00" },
      movimiento: { existencia_anterior: "35.00", existencia_nueva: "60.00", motivo: "Compra a proveedor", origen: "panel" },
    });
    const detalle = (await call("GET", "/CEM-001")).json();
    expect(detalle.producto.existencia).toBe("60.00");
    expect(detalle.historial).toHaveLength(1);
    expect(await agregarItem(paula(repo), { sku: "CEM-001", cantidad: 50 })).toMatchObject({ agregado: true });
  });

  it("suma y resta; el historial va del más reciente al más antiguo", async () => {
    const { call } = await setup();
    await call("POST", "/CEM-001/ajustes", { modo: "sumar", cantidad: "0.10", motivo: "uno" });
    await call("POST", "/CEM-001/ajustes", { modo: "sumar", cantidad: -35.1, motivo: "dos" });
    const { historial, producto: p } = (await call("GET", "/CEM-001")).json();
    expect(p).toMatchObject({ existencia: "0.00", estado: "agotado" });
    expect(historial.map((m: Movimiento) => m.motivo)).toEqual(["dos", "uno"]);
  });

  it("CA-07.8: un ajuste sin motivo se rechaza", async () => {
    const { call, repo } = await setup();
    for (const motivo of [undefined, "", "   "]) {
      const res = await call("POST", "/CEM-001/ajustes", { modo: "fijar", cantidad: 60, motivo });
      expect(res.statusCode).toBe(422);
      expect(res.json().errores.motivo).toBeTruthy();
    }
    expect((await repo.obtener("CEM-001"))!.existencia).toBe("35.00");
  });

  it("CA-06.9: un ajuste que dejaría -5 se rechaza y la existencia no cambia", async () => {
    const { call, repo } = await setup();
    for (const [modo, cantidad] of [["sumar", -40], ["fijar", -5]] as const) {
      const res = await call("POST", "/CEM-001/ajustes", { modo, cantidad, motivo: "Venta" });
      expect(res.statusCode).toBe(422);
      expect(res.json().errores.cantidad).toBeTruthy();
    }
    expect((await repo.obtener("CEM-001"))!.existencia).toBe("35.00");
    expect(await repo.historial("CEM-001")).toEqual([]);
  });
});

describe("atributos y códigos en el panel (RN-08.16, RN-08.17)", () => {
  const defs = [
    { clave: "marca", etiqueta: "Marca", tipo: "texto" as const, buscable: true, para_modelo: true },
    { clave: "voltaje", etiqueta: "Voltaje", tipo: "numero" as const, buscable: false, para_modelo: true },
    { clave: "importado", etiqueta: "Importado", tipo: "booleano" as const, buscable: false, para_modelo: false },
  ];
  async function conAtributos() {
    const repo = new MemoriaRepo([producto("CEM-001")]);
    const app = buildApp({ admin: { passwordHash: HASH, sessionSecret: "secreto-de-prueba", productos: repo, atributos: defs, codigosAlternos: true } });
    const login = await app.inject({ method: "POST", url: "/api/admin/login", payload: { password: PASSWORD } });
    const headers = { cookie: String(login.headers["set-cookie"]).split(";")[0]! };
    return { repo, app, headers };
  }

  it("la lista declara los atributos y el módulo para armar el formulario", async () => {
    const { app, headers } = await conAtributos();
    const body = (await app.inject({ method: "GET", url: "/api/admin/productos", headers })).json();
    expect(body.atributos_def).toHaveLength(3);
    expect(body.codigos_alternos).toBe(true);
  });
  it("guarda atributos válidos y códigos sin repetidos", async () => {
    const { app, headers, repo } = await conAtributos();
    const res = await app.inject({ method: "PATCH", url: "/api/admin/productos/CEM-001", headers,
      payload: { atributos: { marca: " Bosch ", voltaje: "110", importado: true }, codigos: ["SKF-6203", "skf 6203", ""] } });
    expect(res.statusCode).toBe(200);
    expect(repo.productos.get("CEM-001")!.atributos).toEqual({ marca: "Bosch", voltaje: 110, importado: true });
    expect(repo.productos.get("CEM-001")!.codigos).toEqual(["SKF-6203"]);
  });
  it("rechaza atributos con tipo inválido o no declarados, como el CSV", async () => {
    const { app, headers } = await conAtributos();
    const res = await app.inject({ method: "PATCH", url: "/api/admin/productos/CEM-001", headers,
      payload: { atributos: { voltaje: "abc", importado: "si", color: "rojo" } } });
    expect(res.statusCode).toBe(422);
    expect(Object.keys(res.json().errores).sort()).toEqual(["atributos.color", "atributos.importado", "atributos.voltaje"]);
  });
});
