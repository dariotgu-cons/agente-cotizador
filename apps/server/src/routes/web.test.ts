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
