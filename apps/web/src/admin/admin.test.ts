/// <reference types="node" />
// Interfaz del panel (T-3.4): SPEC-07 pantallas, RN-07.15, RN-07.16, CA-07.12; DEC-35.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { rutaPanel } from "../../vite.config.js";
import { crearApi } from "./api.js";
import {
  cantidad,
  datosAjuste,
  datosProducto,
  datosTramos,
  dinero,
  listaSinonimos,
  queryFiltros,
  ruta,
  type Producto,
} from "./model.js";
import { formularioProducto, renderHistorial, renderProductos, vistaLogin, vistaLista } from "./views.js";

const leer = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

const producto: Producto = {
  sku: "CEM-001",
  nombre: "Cemento <gris>",
  descripcion: null,
  categoria: "Cemento y concreto",
  unidad: "saco",
  precio_base: "9.75",
  cantidad_minima: "1.00",
  multiplo: "1.00",
  permite_decimal: false,
  sinonimos: ["cemento", "gris"],
  activo: true,
  imagen_url: null,
  existencia: "35.00",
  existencia_minima: "10.00",
  estado: "disponible",
};

describe("rutas de SPEC-07", () => {
  it.each([
    ["/admin", { vista: "lista" }],
    ["/admin/", { vista: "lista" }],
    ["/admin.html", { vista: "lista" }],
    ["/admin/login", { vista: "login" }],
    ["/admin/productos/nuevo", { vista: "nuevo" }],
    ["/admin/productos/CEM-001", { vista: "producto", sku: "CEM-001" }],
    ["/admin/otra", { vista: "lista" }],
  ])("%s", (path, esperado) => expect(ruta(path)).toEqual(esperado));

  it("Vite sirve admin.html en cualquier ruta /admin y no toca lo demás", () => {
    for (const u of ["/admin", "/admin/login", "/admin/productos/CEM-001?x=1"]) expect(rutaPanel(u)).toBe("/admin.html");
    for (const u of ["/", "/api/admin/productos", "/src/admin/main.ts", "/administrar"]) expect(rutaPanel(u)).toBe(u);
  });

  it("Vite reenvía /api al servidor", () => {
    expect(leer("../../vite.config.ts")).toContain('"/api": target');
  });
});

describe("formato sin aritmética flotante", () => {
  it("dinero y cantidades salen del string decimal", () => {
    expect(dinero("9.75")).toBe("$9.75");
    expect(dinero("1234567.50")).toBe("$1,234,567.50");
    expect(cantidad("35.00")).toBe("35");
    expect(cantidad("2.50")).toBe("2.5");
    expect(cantidad("-3.00")).toBe("-3");
    expect(cantidad("100.00")).toBe("100");
  });
});

describe("datos que se envían a la API", () => {
  const campos = {
    sku: " cem-009 ",
    nombre: "Cal",
    descripcion: "",
    categoria: "Cemento y concreto",
    unidad: "saco",
    precio_base: "10,25",
    cantidad_minima: "1",
    multiplo: "1",
    existencia: "5",
    existencia_minima: "2",
    sinonimos: "cal\n cal viva, piedra 1,5\n\n",
    permite_decimal: false,
    activo: true,
  };

  it("el alta lleva SKU en mayúsculas y existencia; la coma decimal se acepta", () => {
    expect(datosProducto(campos, true)).toEqual({
      sku: "CEM-009",
      nombre: "Cal",
      descripcion: "",
      categoria: "Cemento y concreto",
      unidad: "saco",
      precio_base: "10.25",
      cantidad_minima: "1",
      multiplo: "1",
      existencia: "5",
      existencia_minima: "2",
      sinonimos: ["cal", "cal viva", "piedra 1,5"],
      permite_decimal: false,
      activo: true,
    });
  });

  it("la edición no manda SKU ni existencia (RN-07.7, RN-06.3)", () => {
    const d = datosProducto(campos, false);
    expect(d).not.toHaveProperty("sku");
    expect(d).not.toHaveProperty("existencia");
  });

  it("DEC-35 sinónimos uno por línea o separados por coma", () => {
    expect(listaSinonimos("grava, piedrín\nripio")).toEqual(["grava", "piedrín", "ripio"]);
  });

  it("tramos con fechas vacías como null y ajuste con motivo (RN-07.9, RN-07.10)", () => {
    expect(datosTramos([{ cantidad_min: "50", porcentaje: "5,5", activa: true, vigente_desde: "", vigente_hasta: "2027-01-01" }])).toEqual({
      tramos: [{ cantidad_min: "50", porcentaje: "5.5", activa: true, vigente_desde: null, vigente_hasta: "2027-01-01" }],
    });
    expect(datosAjuste({ modo: "sumar", cantidad: " -2,5 ", motivo: "Venta" })).toEqual({ modo: "sumar", cantidad: "-2.5", motivo: "Venta" });
  });

  it("la consulta de la lista omite filtros vacíos (RN-07.5)", () => {
    expect(queryFiltros({ q: "", categoria: "", estado: "", activo: "" })).toBe("");
    expect(queryFiltros({ q: "cem gris", categoria: "", estado: "bajo", activo: "true" })).toBe("?q=cem+gris&estado=bajo&activo=true");
  });
});

describe("cliente de la API", () => {
  const respuesta = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status });
  const con = (r: Response | Error) => {
    const alSinSesion = vi.fn();
    const fetchFn = vi.fn(async (_u: string, _o?: RequestInit) => {
      if (r instanceof Error) throw r;
      return r;
    });
    return { api: crearApi(fetchFn, alSinSesion), fetchFn, alSinSesion };
  };

  it("manda JSON a /api/admin", async () => {
    const { api, fetchFn } = con(respuesta(200, { ok: true }));
    expect(await api("PATCH", "/productos/CEM-001", { precio_base: "10.25" })).toEqual({ ok: true, datos: { ok: true } });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("/api/admin/productos/CEM-001");
    expect(init).toMatchObject({ method: "PATCH", body: '{"precio_base":"10.25"}', headers: { "content-type": "application/json" } });
  });

  it("sin cuerpo no declara content-type y FormData va tal cual", async () => {
    const { api, fetchFn } = con(respuesta(200, {}));
    await api("POST", "/logout");
    expect(fetchFn.mock.calls[0]![1]).not.toHaveProperty("headers");
    const form = new FormData();
    const otro = con(respuesta(200, {}));
    await otro.api("PUT", "/productos/CEM-001/imagen", form);
    expect(otro.fetchFn.mock.calls[0]![1]).toMatchObject({ body: form });
  });

  it("RN-07.15 devuelve los errores por campo", async () => {
    const { api } = con(respuesta(422, { errores: { sku: "Ya existe." } }));
    expect(await api("POST", "/productos", {})).toEqual({ ok: false, status: 422, errores: { sku: "Ya existe." } });
  });

  it("401 avisa que no hay sesión, salvo en el login", async () => {
    const a = con(respuesta(401, { error: "no_autorizado" }));
    await a.api("GET", "/productos");
    expect(a.alSinSesion).toHaveBeenCalled();
    const b = con(respuesta(401, { errores: { password: "Contraseña incorrecta." } }));
    expect(await b.api("POST", "/login", { password: "x" })).toMatchObject({ errores: { password: "Contraseña incorrecta." } });
    expect(b.alSinSesion).not.toHaveBeenCalled();
  });

  it("sin red o sin JSON devuelve un error general", async () => {
    for (const r of [new Error("sin red"), new Response("<html>", { status: 500 })]) {
      const res = await con(r).api("GET", "/productos");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.errores.general).toBeTruthy();
    }
  });
});

describe("pantallas de SPEC-07", () => {
  it("entrar pide solo la contraseña y muestra su error junto al campo", () => {
    const html = vistaLogin();
    expect(html).toContain('type="password"');
    expect(html).toContain('data-error="password"');
  });

  it("RN-07.5 lista con búsqueda, filtros y las columnas pedidas", () => {
    const filtros = vistaLista({ q: "", categoria: "", estado: "", activo: "" }, ["Acero"]);
    for (const n of ["q", "categoria", "estado", "activo"]) expect(filtros).toContain(`name="${n}"`);
    expect(filtros).toContain("/admin/productos/nuevo");
    const tabla = renderProductos([producto]);
    for (const c of ["SKU", "Nombre", "Categoría", "Unidad", "Precio base", "Existencia", "Estado", "Activo"]) {
      expect(tabla).toContain(`data-label="${c}"`);
    }
    expect(tabla).toContain("$9.75");
    expect(tabla).toContain("Cemento &lt;gris&gt;");
    expect(tabla).toContain('data-accion="ajustar"');
    expect(tabla).toContain("Desactivar");
    expect(renderProductos([{ ...producto, activo: false }])).toContain("Activar");
  });

  it("RN-07.6 alta con todos los campos, SKU y existencia inicial; DEC-35 ayuda de sinónimos", () => {
    const html = formularioProducto(null, ["saco", "m²"], ["Acero"]);
    for (const n of ["sku", "nombre", "descripcion", "categoria", "unidad", "precio_base", "cantidad_minima", "multiplo", "permite_decimal", "existencia", "existencia_minima", "sinonimos", "activo", "imagen"]) {
      expect(html).toContain(`name="${n}"`);
      expect(html).toContain(`data-error="${n}"`);
    }
    expect(html).toMatch(/piedrín/);
    expect(html).toMatch(/región/);
  });

  it("RN-07.7 la edición no permite cambiar el SKU ni la existencia", () => {
    const html = formularioProducto(producto, ["saco"], []);
    expect(html).not.toContain('name="sku"');
    expect(html).not.toContain('name="existencia"');
    expect(html).toContain('value="9.75"');
    expect(html).toContain("cemento\ngris");
    expect(html).toContain('value="Cemento &lt;gris&gt;"');
  });

  it("RN-07.11 historial con anterior, nueva y motivo", () => {
    const html = renderHistorial([
      { fecha: "2026-12-13T10:00:00.000Z", existencia_anterior: "35.00", existencia_nueva: "0.00", motivo: "Venta en tienda", origen: "panel" },
    ]);
    expect(html).toContain("35");
    expect(html).toContain("Venta en tienda");
    expect(renderHistorial([])).toContain("Sin movimientos");
  });
});

describe("RN-07.16, CA-07.12 responsivo desde 360 px", () => {
  const html = leer("../../admin.html");
  const css = leer("./admin.css");

  it("español, con viewport, marca y botón Salir", () => {
    expect(html).toContain('<html lang="es">');
    expect(html).toContain("width=device-width");
    expect(html).toContain('id="marca"');
    expect(html).toMatch(/id="btn-salir"[^>]*>Salir</);
    expect(html).toContain('src="/src/admin/main.ts"');
  });

  it("en pantallas angostas la tabla pasa a tarjetas", () => {
    expect(css).toMatch(/@media \(max-width: 799px\)[\s\S]*content: attr\(data-label\)/);
  });
});

describe("atributos y códigos en el formulario (RN-08.16, RN-08.17)", () => {
  const base = { sku: "CEM-009", nombre: "Cal", descripcion: "", categoria: "C", unidad: "saco", precio_base: "1", cantidad_minima: "1", multiplo: "1", existencia: "1", existencia_minima: "1", sinonimos: "", permite_decimal: false, activo: true };
  it("sin módulo ni atributos no agrega campos", () => {
    const d = datosProducto(base, false);
    expect(d).not.toHaveProperty("codigos");
    expect(d).not.toHaveProperty("atributos");
  });
  it("arma codigos y atributos según su tipo", () => {
    const extras = {
      codigos: true,
      atributos: [
        { clave: "marca", etiqueta: "Marca", tipo: "texto" as const },
        { clave: "voltaje", etiqueta: "Voltaje", tipo: "numero" as const },
        { clave: "importado", etiqueta: "Importado", tipo: "booleano" as const },
      ],
    };
    const d = datosProducto({ ...base, codigos: "SKF-1\nOEM 2, X3", atributo_marca: "Bosch", atributo_voltaje: "110,5", atributo_importado: true }, false, extras);
    expect(d.codigos).toEqual(["SKF-1", "OEM 2", "X3"]);
    expect(d.atributos).toEqual({ marca: "Bosch", voltaje: "110.5", importado: true });
  });
});
