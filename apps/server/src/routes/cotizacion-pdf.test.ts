// T-4.2: PDF de la cotización (SPEC-05 RN-05.12; CA-05.1, CA-05.3, CA-05.4, CA-05.6).
import { inflateSync } from "node:zlib";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CotizacionPublica } from "@paula/db";
import { buildApp } from "../app.js";
import { CORREO, ejemploA, HOY, repo, TOKEN } from "../cotizacion/ejemplo-a.fixture.js";
import { cargarMiniatura } from "../cotizacion/miniatura.js";

const PNG = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#4a5563" } }).png().toBuffer();

async function pedir(c = ejemploA(), url = `/c/${TOKEN}/pdf`, miniatura: (url: string) => Promise<Buffer | null> = async () => PNG) {
  const app = buildApp({ publica: { repo: repo(c), hoy: () => HOY, miniatura } });
  const res = await app.inject({ method: "GET", url });
  await app.close();
  return res;
}

/** Texto de las páginas: cada bloque TJ de pdfkit, decodificado. */
function textoPdf(pdf: Buffer): string {
  const win = new TextDecoder("windows-1252");
  const crudo = pdf.toString("latin1");
  const partes: string[] = [];
  for (const m of crudo.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let s: string;
    try {
      s = inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1");
    } catch {
      continue;
    }
    for (const tj of s.matchAll(/\[([^\]]*)\] TJ/g)) {
      partes.push([...tj[1]!.matchAll(/<([0-9a-f]*)>/g)].map((h) => win.decode(Buffer.from(h[1]!, "hex"))).join(""));
    }
  }
  return partes.join(" ").replace(/\s+/g, " ");
}

const veces = (texto: string, parte: string) => texto.split(parte).length - 1;

describe("contenido (RN-05.12)", () => {
  it("CA-05.1 muestra los montos por línea, IVA 49.47 y total 430.02 del Ejemplo A", async () => {
    const t = textoPdf((await pedir()).rawPayload);
    for (const x of ["CEM-001", "Cemento gris 42.5 kg", "20 saco", "$9.75", "5% (-$9.75)", "$185.25"]) expect(t).toContain(x);
    for (const x of ["ACE-001", "Varilla 3/8", "50 unidad", "$4.20", "7% (-$14.70)", "$195.30"]) expect(t).toContain(x);
    for (const x of ["Subtotal neto $380.55", "IVA 13% $49.47", "Total (USD) $430.02"]) expect(t).toContain(x);
  });

  it("lleva encabezado, cliente enmascarado, notas y contacto, igual que la página", async () => {
    const res = await pedir();
    const t = textoPdf(res.rawPayload);
    for (const x of [
      "Materiales Horizonte", "Cotización COT-2026-0007", "Emitida 2026-12-12", "Vigente hasta 2026-12-27", "enviada",
      "Darío <b>", "Constructora Sol", "d***@yopmail.com",
      "Precios en dólares (USD). Cotización válida hasta 2026-12-27.",
      "+503 2200-0000", "ventas.materialeshorizonte@yopmail.com",
    ]) expect(t).toContain(x);
    const crudo = res.rawPayload.toString("latin1");
    expect(crudo).toContain("tel:+50322000000");
    expect(crudo).toContain("mailto:ventas.materialeshorizonte@yopmail.com");
    expect(t).not.toContain(CORREO);
    expect(t).not.toContain("Sujeto a disponibilidad");
    expect(t).not.toContain("venció");
  });

  it("incluye las miniaturas y sin imagen deja el marcador", async () => {
    const miniatura = vi.fn(async () => PNG);
    expect((await pedir(ejemploA(), undefined, miniatura)).rawPayload.toString("latin1")).toContain("/Subtype /Image");
    expect(miniatura).toHaveBeenCalledWith("/img/categorias/cemento.svg");
    expect(miniatura).toHaveBeenCalledWith("https://img.test/ACE-001.webp");
    const sin = (await pedir(ejemploA(), undefined, async () => null)).rawPayload;
    expect(veces(textoPdf(sin), "Sin imagen")).toBe(2);
    expect(sin.toString("latin1")).not.toContain("/Subtype /Image");
  });

  it("CA-05.3 vencida lleva el estado y el aviso", async () => {
    const t = textoPdf((await pedir(ejemploA({ vigente_hasta: "2026-12-12" }))).rawPayload);
    expect(t).toContain("vencida");
    expect(t).toContain("Esta cotización venció el 2026-12-12; los precios pueden haber cambiado");
    expect(t).toContain("$430.02");
  });

  it("DEC-50 una aceptada vencida lleva el estado vencida y el aviso", async () => {
    const t = textoPdf((await pedir(ejemploA({ estado: "aceptada", vigente_hasta: "2026-12-12" }))).rawPayload);
    expect(t).toContain("vencida");
    expect(t).toContain("Esta cotización venció el 2026-12-12; los precios pueden haber cambiado");
    expect(t).not.toContain("aceptada");
  });

  it("CA-05.4 la línea sujeta a disponibilidad lleva la leyenda y el pie la nota", async () => {
    const c = ejemploA();
    c.lineas[1]!.sujeto_disponibilidad = true;
    const t = textoPdf((await pedir(c)).rawPayload);
    expect(veces(t, "Sujeto a disponibilidad")).toBe(1);
    expect(t.indexOf("Sujeto a disponibilidad")).toBeGreaterThan(t.indexOf("ACE-001"));
    expect(t).toContain("Las cantidades sujetas a disponibilidad las confirma un asesor antes de facturar.");
  });

  it("con muchas líneas pasa de página, repite el encabezado de la tabla y no pierde ninguna", async () => {
    const base = ejemploA();
    const lineas: CotizacionPublica["lineas"] = Array.from({ length: 30 }, (_, i) => ({ ...base.lineas[0]!, sku: `SKU-${i}X` }));
    const res = await pedir(ejemploA({ lineas }));
    const t = textoPdf(res.rawPayload);
    const paginas = res.rawPayload.toString("latin1").match(/\/Type \/Page\b/g)!.length;
    expect(paginas).toBeGreaterThan(1);
    expect(paginas).toBeLessThan(5);
    for (let i = 0; i < 30; i++) expect(veces(t, `SKU-${i}X`)).toBe(1);
    expect(veces(t, "Precio unitario")).toBeGreaterThan(1);
    expect(t).toContain("Total (USD) $430.02");
  });
});

describe("descarga (RN-05.12, RN-05.2)", () => {
  it("CA-05.6 descarga <folio>.pdf en tamaño carta en menos de 3 s", async () => {
    const inicio = performance.now();
    const res = await pedir(ejemploA(), undefined, cargarMiniaturaSinRed);
    expect(performance.now() - inicio).toBeLessThan(3000);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toBe('attachment; filename="COT-2026-0007.pdf"');
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-robots-tag"]).toBe("noindex");
    expect(res.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
    expect(res.rawPayload.toString("latin1")).toContain("/MediaBox [0 0 612 792]");
  });

  it("un token inventado o mal formado responde 404 sin PDF", async () => {
    for (const token of ["zzzzzzzzzzzzzzzzzzzzzz", "corto"]) {
      const res = await pedir(ejemploA(), `/c/${token}/pdf`);
      expect(res.statusCode).toBe(404);
      expect(res.headers["content-type"]).toContain("text/html");
      expect(res.body).toContain("No encontramos esta cotización");
    }
  });
});

/** Cargador real, sin salir a internet: la imagen remota falla. */
const cargarMiniaturaSinRed = (url: string) =>
  cargarMiniatura(url, (async () => new Response(null, { status: 404 })) as typeof fetch);

describe("miniaturas", () => {
  afterEach(() => vi.useRealTimers());

  const esPng = (b: Buffer | null) => expect(b?.subarray(1, 4).toString()).toBe("PNG");

  it("convierte a PNG la genérica SVG de la categoría y una WebP remota", async () => {
    esPng(await cargarMiniatura("/img/categorias/cemento.svg"));
    const webp = await sharp(PNG).webp().toBuffer();
    esPng(await cargarMiniatura("https://img.test/a.webp", (async () => new Response(new Uint8Array(webp))) as typeof fetch));
  });

  it("devuelve null si no existe, sale de la carpeta pública, no es http o no es imagen", async () => {
    const respuesta = (cuerpo: string, status = 200) => (async () => new Response(cuerpo, { status })) as typeof fetch;
    expect(await cargarMiniatura("/img/categorias/no-existe.svg")).toBeNull();
    expect(await cargarMiniatura("/img/../../package.json")).toBeNull();
    expect(await cargarMiniatura("file:///etc/passwd")).toBeNull();
    expect(await cargarMiniatura("https://img.test/a.webp", respuesta("x", 404))).toBeNull();
    expect(await cargarMiniatura("https://img.test/a.webp", respuesta("no soy imagen"))).toBeNull();
  });

  it("CA-05.6 una imagen remota que no responde se abandona antes de 3 s", async () => {
    const colgada = ((_: unknown, init?: RequestInit) =>
      new Promise((_ok, error) => init!.signal!.addEventListener("abort", () => error(new Error("timeout"))))) as typeof fetch;
    const inicio = performance.now();
    expect(await cargarMiniatura("https://img.test/a.webp", colgada)).toBeNull();
    expect(performance.now() - inicio).toBeLessThan(2500);
  }, 5000);
});
