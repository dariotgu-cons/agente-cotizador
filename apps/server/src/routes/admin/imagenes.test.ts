/// <reference types="node" />
// Imágenes de producto (RN-07.17; CA-07.11).
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../admin/password.js";
import { buildApp } from "../../app.js";

const PASSWORD = "clave-de-prueba-123";
const HASH = await hashPassword(PASSWORD);
const MB = 1024 * 1024;

/** Imagen de ruido (no comprime): el archivo pesa cerca de ancho * alto * 3. */
const ruido = (width: number, height: number, format: "png" | "jpeg" | "webp" | "gif" = "png") =>
  sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } }).toFormat(format).toBuffer();

let png15: Buffer;
let png3: Buffer;
beforeAll(async () => {
  png15 = await ruido(1000, 525);
  png3 = await ruido(1200, 875);
});

async function setup(opts: { maxMb?: number; fallaStorage?: boolean } = {}) {
  const urls = new Map<string, string | null>([["CEM-001", "/img/categorias/cemento.svg"]]);
  const archivos = new Map<string, Buffer>();
  const app = buildApp({
    admin: {
      passwordHash: HASH,
      sessionSecret: "secreto-de-prueba",
      imagenes: {
        maxMb: async () => opts.maxMb ?? 2,
        existe: async (sku) => urls.has(sku),
        guardarUrl: async (sku, url) => void urls.set(sku, url),
        storage: {
          async subir(nombre, data) {
            if (opts.fallaStorage) throw new Error("sin red");
            archivos.set(nombre, data);
            return `https://x.supabase.co/storage/v1/object/public/productos/${nombre}`;
          },
          async borrar(nombre) {
            archivos.delete(nombre);
          },
        },
      },
    },
  });
  const login = await app.inject({ method: "POST", url: "/api/admin/login", payload: { password: PASSWORD } });
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;

  const subir = (data: Buffer, { sku = "CEM-001", campo = "imagen", conSesion = true } = {}) => {
    const b = "----limite";
    const payload = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${campo}"; filename="f.png"\r\nContent-Type: image/png\r\n\r\n`),
      data,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    return app.inject({
      method: "PUT",
      url: `/api/admin/productos/${sku}/imagen`,
      headers: { "content-type": `multipart/form-data; boundary=${b}`, ...(conSesion ? { cookie } : {}) },
      payload,
    });
  };
  const quitar = (sku = "CEM-001", conSesion = true) =>
    app.inject({ method: "DELETE", url: `/api/admin/productos/${sku}/imagen`, headers: conSesion ? { cookie } : {} });
  return { urls, archivos, subir, quitar, app, cookie };
}

describe("subir imagen (RN-07.17)", () => {
  it("CA-07.11: un PNG de 1.5 MB queda como WebP de máximo 800 px, llamado <SKU>.webp", async () => {
    expect(png15.length).toBeGreaterThan(1.4 * MB);
    expect(png15.length).toBeLessThan(2 * MB);
    const s = await setup();
    const res = await s.subir(png15);
    expect(res.statusCode).toBe(200);
    const meta = await sharp(s.archivos.get("CEM-001.webp")!).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([800, 420]);
    expect(res.json().imagen_url).toMatch(/\/productos\/CEM-001\.webp\?v=\d+$/);
    expect(s.urls.get("CEM-001")).toBe(res.json().imagen_url);
  });

  it("CA-07.11: una de 3 MB se rechaza y no cambia nada", async () => {
    expect(png3.length).toBeGreaterThan(3 * MB);
    const s = await setup();
    const res = await s.subir(png3);
    expect(res.statusCode).toBe(422);
    expect(res.json().errores.imagen).toContain("2 MB");
    expect(s.archivos.size).toBe(0);
    expect(s.urls.get("CEM-001")).toBe("/img/categorias/cemento.svg");
  });

  it("el límite sale de max_imagen_mb", async () => {
    const s = await setup({ maxMb: 4 });
    expect((await s.subir(png3)).statusCode).toBe(200);
  });

  it("acepta JPG y WebP, sin agrandar las pequeñas", async () => {
    for (const formato of ["jpeg", "webp"] as const) {
      const s = await setup();
      expect((await s.subir(await ruido(120, 90, formato))).statusCode).toBe(200);
      const meta = await sharp(s.archivos.get("CEM-001.webp")!).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["webp", 120, 90]);
    }
  });

  it("rechaza otros formatos, archivos dañados y envíos sin archivo", async () => {
    const s = await setup();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const danado = Buffer.concat([(await ruido(50, 50)).subarray(0, 40), Buffer.from("basura")]);
    for (const data of [await ruido(10, 10, "gif"), svg, danado, Buffer.from("hola"), Buffer.alloc(0)]) {
      const res = await s.subir(data);
      expect(res.statusCode).toBe(422);
      expect(res.json().errores.imagen).toBeTruthy();
    }
    expect((await s.subir(png15, { campo: "otro" })).statusCode).toBe(422);
    const sinMultipart = await s.app.inject({ method: "PUT", url: "/api/admin/productos/CEM-001/imagen", headers: { cookie: s.cookie }, payload: {} });
    expect(sinMultipart.statusCode).toBe(422);
    expect(s.archivos.size).toBe(0);
  });

  it("404 si el producto no existe y 422 si el SKU no tiene formato", async () => {
    const s = await setup();
    const data = await ruido(20, 20);
    expect((await s.subir(data, { sku: "CEM-999" })).statusCode).toBe(404);
    expect((await s.subir(data, { sku: "..%2Fx" })).statusCode).toBe(422);
    expect((await s.quitar("CEM-999")).statusCode).toBe(404);
    expect(s.archivos.size).toBe(0);
  });

  it("si Storage falla responde 502 y conserva la imagen anterior", async () => {
    const s = await setup({ fallaStorage: true });
    const res = await s.subir(await ruido(20, 20));
    expect(res.statusCode).toBe(502);
    expect(res.json().errores.imagen).toBeTruthy();
    expect(s.urls.get("CEM-001")).toBe("/img/categorias/cemento.svg");
  });

  it("exige sesión (RN-07.4)", async () => {
    const s = await setup();
    expect((await s.subir(png15, { conSesion: false })).statusCode).toBe(401);
    expect((await s.quitar("CEM-001", false)).statusCode).toBe(401);
  });
});

describe("quitar imagen (RN-07.17)", () => {
  it("borra el archivo y deja el producto sin imagen", async () => {
    const s = await setup();
    await s.subir(await ruido(20, 20));
    const res = await s.quitar();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ sku: "CEM-001", imagen_url: null });
    expect(s.urls.get("CEM-001")).toBeNull();
    expect(s.archivos.size).toBe(0);
  });
});
