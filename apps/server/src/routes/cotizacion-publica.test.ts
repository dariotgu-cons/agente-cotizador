// T-4.1: página pública /c/:token (SPEC-05 RN-05.1 a RN-05.11 y RN-05.13 a RN-05.16).
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { calcularCotizacion, type ReglaPrecio } from "@paula/agent";
import type { CotizacionAdminDetalle, CotizacionesAdminRepo, CotizacionPublica, CotizacionPublicaRepo } from "@paula/db";
import { hashPassword } from "../admin/password.js";
import { buildApp } from "../app.js";
import { SCRIPT_PAGINA } from "../cotizacion/pagina.js";

const TOKEN = "Ab3_dEf6-hIj9KlMnOpQrS"; // 22 caracteres
const HOY = "2026-12-13";
const CORREO = "dario.cliente@yopmail.com";

/** Ejemplo A de SPEC-02, con los montos que emitiría el motor de precios. */
function ejemploA(cambios: Partial<CotizacionPublica> = {}): CotizacionPublica {
  const regla = (sku: string, cantidad_min: number, pct: string): ReglaPrecio => ({
    sku, cantidad_min, pct, tipo: "volumen", activa: true, vigente_desde: null, vigente_hasta: null,
  });
  const calc = calcularCotizacion(
    [
      { sku: "CEM-001", cantidad: 20, precio_unitario: "9.75" },
      { sku: "ACE-001", cantidad: 50, precio_unitario: "4.20" },
    ],
    [regla("CEM-001", 20, "0.05"), regla("ACE-001", 50, "0.07")],
    { iva_pct: "0.13" },
    HOY,
  );
  const datos = [
    { nombre: "Cemento gris 42.5 kg", unidad: "saco", categoria: "Cemento y concreto", imagen_url: null },
    { nombre: "Varilla 3/8", unidad: "unidad", categoria: "Acero y varilla", imagen_url: "https://img.test/ACE-001.webp" },
  ];
  return {
    folio: "COT-2026-0007",
    fecha: "2026-12-13T02:30:00.000Z", // 12 de diciembre en El Salvador
    estado: "enviada",
    vigente_hasta: "2026-12-27",
    cliente: "Darío <b>",
    empresa: "Constructora Sol",
    correo: CORREO,
    subtotal_neto: calc.subtotal_neto,
    iva: calc.iva,
    iva_pct: "0.1300",
    total: calc.total,
    lineas: calc.lineas.map((l, i) => ({
      ...datos[i]!,
      sku: l.sku,
      cantidad: l.cantidad.toFixed(2),
      precio_unitario: l.precio_unitario,
      pct_descuento: Number(l.pct_descuento).toFixed(4),
      descuento: l.descuento,
      neto: l.neto,
      sujeto_disponibilidad: false,
    })),
    ...cambios,
  };
}

function repo(c: CotizacionPublica): CotizacionPublicaRepo {
  return {
    obtener: vi.fn(async (token: string) => (token === TOKEN ? structuredClone(c) : null)),
    empresa: async () => ({
      nombre: "Materiales Horizonte",
      telefono: "+503 2200-0000",
      correo: "ventas.materialeshorizonte@yopmail.com",
    }),
  };
}

async function pagina(c = ejemploA(), url = `/c/${TOKEN}`) {
  const r = repo(c);
  const app = buildApp({ publica: { repo: r, hoy: () => HOY } });
  const res = await app.inject({ method: "GET", url });
  await app.close();
  return { res, html: res.body, repo: r };
}

/** Texto visible, sin etiquetas ni estilos ni script. */
const texto = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

const filas = (html: string) => [...html.matchAll(/<tr class="linea"[\s\S]*?<\/tr>/g)].map((m) => texto(m[0]));

describe("contenido (RN-05.4 a RN-05.9)", () => {
  it("CA-05.1 muestra los montos por línea, IVA 49.47 y total 430.02 del Ejemplo A", async () => {
    const { res, html } = await pagina();
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    const [cem, ace, ...resto] = filas(html);
    expect(resto).toEqual([]);
    for (const t of ["CEM-001", "Cemento gris 42.5 kg", "20 saco", "$9.75", "5% (-$9.75)", "$185.25"]) expect(cem).toContain(t);
    for (const t of ["ACE-001", "Varilla 3/8", "50 unidad", "$4.20", "7% (-$14.70)", "$195.30"]) expect(ace).toContain(t);
    const t = texto(html);
    expect(t).toContain("Subtotal neto $380.55");
    expect(t).toContain("IVA 13% $49.47");
    expect(t).toContain("Total (USD) $430.02");
  });

  it("encabezado, cliente con correo enmascarado, notas y contacto", async () => {
    const { html } = await pagina();
    const t = texto(html);
    for (const x of ["Materiales Horizonte", "COT-2026-0007", "Emitida 2026-12-12", "Vigente hasta 2026-12-27", "enviada"]) {
      expect(t).toContain(x);
    }
    expect(html).toContain("<svg"); // logo
    expect(t).toContain("Constructora Sol");
    expect(t).toContain("d***@yopmail.com");
    expect(t).toContain("Precios en dólares (USD). Cotización válida hasta 2026-12-27.");
    expect(html).toContain('href="tel:+50322000000"');
    expect(html).toContain('href="mailto:ventas.materialeshorizonte@yopmail.com"');
    expect(t).not.toContain("Sujeto a disponibilidad");
    expect(t).not.toContain("disponibilidad las confirma");
  });

  it("miniatura: la imagen del producto o la genérica de la categoría", async () => {
    const { html } = await pagina();
    expect(html).toContain('src="/img/categorias/cemento.svg"');
    expect(html).toContain('src="https://img.test/ACE-001.webp"');
  });

  it("escapa los datos que escribe el cliente", async () => {
    const { html } = await pagina();
    expect(html).toContain("Darío &lt;b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("sin empresa ni correo no quedan campos vacíos", async () => {
    const { html } = await pagina(ejemploA({ empresa: null, correo: null }));
    expect(texto(html)).not.toMatch(/Empresa|Correo /);
    expect(html).not.toContain("***");
  });

  it("CA-05.4 la línea sujeta a disponibilidad lleva la leyenda y el pie la nota", async () => {
    const c = ejemploA();
    c.lineas[1]!.sujeto_disponibilidad = true;
    const { html } = await pagina(c);
    const [cem, ace] = filas(html);
    expect(cem).not.toContain("Sujeto a disponibilidad");
    expect(ace).toContain("Sujeto a disponibilidad");
    expect(texto(html)).toContain("Las cantidades sujetas a disponibilidad las confirma un asesor antes de facturar.");
  });
});

describe("acceso (RN-05.1 a RN-05.3)", () => {
  it("CA-05.2 un token inventado responde 404 sin revelar folios", async () => {
    for (const url of ["/c/zzzzzzzzzzzzzzzzzzzzzz", "/c/corto", "/c/COT-2026-0007", "/c/a/b", `/c/${"x".repeat(300)}`, "/c/"]) {
      const { res, html } = await pagina(ejemploA(), url);
      expect(res.statusCode, url).toBe(404);
      expect(res.headers["content-type"], url).toContain("text/html");
      expect(texto(html), url).toContain("No encontramos esta cotización");
      expect(html, url).toContain('name="robots" content="noindex"');
      expect(html, url).not.toContain("COT-2026");
    }
  });

  it("un token sin formato válido no llega a la base", async () => {
    const { repo: r } = await pagina(ejemploA(), "/c/corto");
    expect(r.obtener).not.toHaveBeenCalled();
  });

  it("CA-05.8 lleva noindex y no trae existencias, IDs internos ni el correo completo", async () => {
    const extra = { id: "3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f", existencia: "987654.00", conversacion_id: "conv-secreta" };
    const c = ejemploA();
    Object.assign(c, extra);
    c.lineas.forEach((l) => Object.assign(l, extra));
    const { res, html } = await pagina(c);
    expect(html).toContain('<meta name="robots" content="noindex"');
    expect(res.headers["x-robots-tag"]).toBe("noindex");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(html).not.toMatch(/existencia|987654|conv-secreta|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i);
    expect(html).not.toContain(CORREO);
    expect(html).not.toContain("dario.cliente");
  });
});

describe("vigencia (RN-05.11)", () => {
  it("CA-05.3 vigente hasta ayer muestra vencida y el aviso, sin ocultar el contenido", async () => {
    const { res, html } = await pagina(ejemploA({ vigente_hasta: "2026-12-12" }));
    expect(res.statusCode).toBe(200);
    const t = texto(html);
    expect(html).toContain('class="estado estado--vencida">vencida<');
    expect(t).toContain("Esta cotización venció el 2026-12-12; los precios pueden haber cambiado");
    expect(t).toContain("$430.02");
  });

  it("el último día de vigencia sigue enviada", async () => {
    const { html } = await pagina(ejemploA({ vigente_hasta: HOY }));
    expect(html).toContain('class="estado estado--enviada">enviada<');
    expect(texto(html)).not.toContain("venció");
  });

  it("CA-05.9 marcada como aceptada en el panel, la página muestra ese estado al recargar", async () => {
    const c = ejemploA();
    const hash = await hashPassword("clave-de-prueba-123");
    const admin: CotizacionesAdminRepo = {
      listar: async () => [],
      obtener: async () =>
        ({ ...c, token_publico: TOKEN, lineas: [], mensajes: [] }) as unknown as CotizacionAdminDetalle,
      aceptar: async () => ((c.estado = "aceptada"), true),
    };
    const publica = repo(c);
    publica.obtener = async () => structuredClone(c);
    const app = buildApp({
      publica: { repo: publica, hoy: () => HOY },
      admin: { passwordHash: hash, sessionSecret: "secreto-de-prueba", cotizaciones: admin, hoy: () => HOY },
    });
    const ver = async () => (await app.inject({ method: "GET", url: `/c/${TOKEN}` }));
    expect((await ver()).body).toContain("estado--enviada");
    const login = await app.inject({ method: "POST", url: "/api/admin/login", payload: { password: "clave-de-prueba-123" } });
    const cambio = await app.inject({
      method: "PATCH",
      url: `/api/admin/cotizaciones/${c.folio}`,
      headers: { cookie: String(login.headers["set-cookie"]).split(";")[0]! },
      payload: { estado: "aceptada" },
    });
    expect(cambio.statusCode).toBe(200);
    const despues = await ver();
    expect(despues.body).toContain('class="estado estado--aceptada">aceptada<');
    expect(despues.headers["cache-control"]).toBe("no-store");
    await app.close();
  });
});

describe("diseño y acciones (RN-05.13 a RN-05.15)", () => {
  it("CA-05.5 los 3 botones, viewport móvil, tarjetas en celular e impresión sin botones", async () => {
    const { html } = await pagina();
    expect(html).toContain('name="viewport" content="width=device-width, initial-scale=1"');
    const acciones = /<nav class="acciones"[\s\S]*?<\/nav>/.exec(html)![0];
    for (const b of ["Descargar PDF", "Compartir", "Imprimir"]) expect(texto(acciones)).toContain(b);
    expect(acciones).toContain(`href="/c/${TOKEN}/pdf"`);
    expect(html).toContain("@media screen and (max-width: 719px)");
    expect(html).toMatch(/@media print\s*\{[^@]*\.acciones[^{]*\{\s*display: none/);
  });

  /** Ejecuta el script de la página contra un DOM mínimo. */
  function navegador(nav: Record<string, unknown>) {
    const manejadores: Record<string, () => unknown> = {};
    const elementos: Record<string, { textContent: string; hidden: boolean; addEventListener: unknown }> = {};
    const el = (id: string) =>
      (elementos[id] ??= {
        textContent: "",
        hidden: true,
        addEventListener: (_: string, f: () => unknown) => (manejadores[id] = f),
      });
    const print = vi.fn();
    runInNewContext(SCRIPT_PAGINA, {
      document: { getElementById: el, title: "Cotización", querySelectorAll: () => [] },
      navigator: nav,
      location: { href: `https://x.test/c/${TOKEN}` },
      window: { print, prompt: vi.fn() },
      setTimeout: () => 0,
      clearTimeout: () => undefined,
    });
    return { click: async (id: string) => void (await manejadores[id]!()), el, print };
  }

  it("CA-05.7 sin Web Share API copia el enlace y avisa", async () => {
    const writeText = vi.fn(async () => undefined);
    const n = navegador({ clipboard: { writeText } });
    await n.click("btn-compartir");
    expect(writeText).toHaveBeenCalledWith(`https://x.test/c/${TOKEN}`);
    expect(n.el("aviso-enlace").textContent).toBe("Enlace copiado");
    expect(n.el("aviso-enlace").hidden).toBe(false);
  });

  it("con Web Share abre el menú nativo y no copia; cancelarlo no hace nada", async () => {
    const writeText = vi.fn();
    const share = vi.fn(async () => {
      throw Object.assign(new Error("cancelado"), { name: "AbortError" });
    });
    const n = navegador({ share, clipboard: { writeText } });
    await n.click("btn-compartir");
    expect(share).toHaveBeenCalledWith({ title: "Cotización", url: `https://x.test/c/${TOKEN}` });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("Imprimir usa la impresión del navegador (RN-05.14)", async () => {
    const n = navegador({});
    await n.click("btn-imprimir");
    expect(n.print).toHaveBeenCalled();
  });
});
