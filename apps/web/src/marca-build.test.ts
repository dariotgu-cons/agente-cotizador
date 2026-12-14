// T-6.5: la web compilada conserva los marcadores que el servidor rellena con `configuracion`
// (RN-08.12, CA-08.7). Los valores por defecto solo se ponen con el servidor de Vite (desarrollo).
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build, createServer } from "vite";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const configFile = resolve(root, "vite.config.ts");

describe("marca en la web (RN-08.12, CA-08.7)", () => {
  it("vite build deja los marcadores para el servidor", async () => {
    const salida = await build({ root, configFile, logLevel: "silent", build: { write: false } });
    const archivos = [salida].flat().flatMap((s) => ("output" in s ? s.output : []));
    for (const nombre of ["index.html", "admin.html"]) {
      const pagina = archivos.find((a) => a.fileName === nombre);
      const html = String(pagina?.type === "asset" ? pagina.source : "");
      expect(html).toContain("<!--marca-->");
      expect(html).toContain("{{empresa}}");
      expect(html).not.toMatch(/Materiales Horizonte|Paula/);
    }
  }, 30_000);

  it("el servidor de desarrollo pone los valores por defecto", async () => {
    const server = await createServer({ root, configFile, logLevel: "silent", server: { middlewareMode: true, ws: false } });
    try {
      const fuente = await readFile(resolve(root, "index.html"), "utf8");
      const html = await server.transformIndexHtml("/index.html", fuente);
      expect(html).not.toContain("{{");
      expect(html).toContain("Materiales Horizonte");
    } finally {
      await server.close();
    }
  }, 30_000);
});
