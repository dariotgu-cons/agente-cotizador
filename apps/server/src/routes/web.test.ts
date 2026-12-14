// T-4.3 (DEC-03): un solo servicio; el servidor entrega apps/web compilado.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";

let webRoot: string;
let app: ReturnType<typeof buildApp>;
const get = (url: string) => app.inject({ method: "GET", url });

beforeAll(async () => {
  webRoot = mkdtempSync(join(tmpdir(), "paula-web-"));
  mkdirSync(join(webRoot, "assets"));
  mkdirSync(join(webRoot, "img", "categorias"), { recursive: true });
  writeFileSync(join(webRoot, "index.html"), "<h1>pagina de Paula</h1>");
  writeFileSync(join(webRoot, "admin.html"), "<h1>panel</h1>");
  writeFileSync(join(webRoot, "assets", "main-abc123.js"), "export {};");
  writeFileSync(join(webRoot, "pcm-worklet.js"), "// worklet");
  writeFileSync(join(webRoot, "img", "categorias", "cemento.svg"), "<svg/>");
  app = buildApp({ webRoot, admin: { passwordHash: "x", sessionSecret: "secreto-de-prueba" } });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  rmSync(webRoot, { recursive: true, force: true });
});

describe("web compilada servida por el servidor", () => {
  it("/ entrega la página de Paula, sin caché para que un deploy se vea al recargar", async () => {
    for (const url of ["/", "/?audio=x"]) {
      const res = await get(url);
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/html");
      expect(res.body).toContain("pagina de Paula");
      expect(res.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("toda ruta /admin/* carga el panel (SPEC-07)", async () => {
    for (const url of ["/admin", "/admin/", "/admin/cotizaciones", "/admin/productos/12?x=1"]) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).toContain("panel");
    }
  });

  it("entrega los archivos compilados y los públicos", async () => {
    const asset = await get("/assets/main-abc123.js");
    expect(asset.statusCode).toBe(200);
    expect(asset.headers["content-type"]).toContain("javascript");
    expect(asset.headers["cache-control"]).toContain("immutable");
    const worklet = await get("/pcm-worklet.js");
    expect(worklet.statusCode).toBe(200);
    expect(worklet.headers["cache-control"]).not.toContain("immutable");
    expect((await get("/img/categorias/cemento.svg")).headers["content-type"]).toContain("image/svg+xml");
  });

  it("no tapa la API: /health responde y /api/admin sigue exigiendo sesión (RN-07.4)", async () => {
    expect((await get("/health")).body).toBe("ok");
    expect((await get("/api/admin/inexistente")).statusCode).toBe(401);
    expect((await get("/no-existe")).statusCode).toBe(404);
    expect((await get("/../package.json")).statusCode).toBe(404);
  });
});

describe("marca inyectada (RN-08.12, CA-08.7)", () => {
  it("index.html y admin.html muestran otra empresa y otro agente", async () => {
    const dir = mkdtempSync(join(tmpdir(), "marca-web-"));
    writeFileSync(join(dir, "index.html"), "<head><!--marca--></head><h1>{{agente}} {{empresa}}</h1>");
    writeFileSync(join(dir, "admin.html"), "<head><!--marca--></head><h1>{{empresa}}</h1>");
    const otra = buildApp({
      webRoot: dir,
      getMarca: async () => ({ nombre_empresa: "Compucenter <MX>", agente_nombre: "Sofía", color_primario: "#112233", logo_url: null }),
    });
    for (const [url, esperado] of [["/", "Sofía Compucenter &lt;MX&gt;"], ["/admin", "Compucenter &lt;MX&gt;"]] as const) {
      const res = await otra.inject({ method: "GET", url });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain(esperado);
      expect(res.body).toContain("--brand:#112233");
      expect(res.body).not.toMatch(/Paula|Horizonte|\{\{/);
    }
    const lleno = await otra.inject({ method: "POST", url: "/session" });
    expect(lleno.statusCode).toBeLessThan(500);
    await otra.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("sin configuración usa los valores por defecto", async () => {
    const res = await get("/");
    expect(res.body).toContain("pagina de Paula");
  });
});

describe("fallback y rutas directas (RN-08.12, CA-08.7)", () => {
  it("sin build web, la página de respaldo usa el agente configurado", async () => {
    const sin = buildApp({ getMarca: async () => ({ nombre_empresa: "X", agente_nombre: "Sofía", color_primario: null, logo_url: null }) });
    const res = await sin.inject({ method: "GET", url: "/" });
    expect(res.body).toContain("Sofía");
    expect(res.body).not.toContain("Paula");
    await sin.close();
  });

  it("/index.html y /admin.html redirigen a las rutas con marca", async () => {
    const a = await get("/index.html?x=1");
    expect(a.statusCode).toBe(302);
    expect(a.headers.location).toBe("/");
    const b = await get("/admin.html");
    expect(b.statusCode).toBe(302);
    expect(b.headers.location).toBe("/admin");
  });
});
