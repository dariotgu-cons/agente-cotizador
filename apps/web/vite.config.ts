import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Connect, type Plugin } from "vite";

const target = `http://localhost:${process.env.PORT ?? 3000}`;
const pages = ["index.html", "admin.html"].filter((f) => existsSync(resolve(import.meta.dirname, f)));

/** El panel es una sola página: toda ruta /admin/* carga admin.html (SPEC-07, pantallas). */
export const rutaPanel = (url: string): string => (/^\/admin(\/|\?|$)/.test(url) ? "/admin.html" : url);

const reescribir: Connect.NextHandleFunction = (req, _res, next) => {
  if (req.url) req.url = rutaPanel(req.url);
  next();
};

const rutasPanel: Plugin = {
  name: "rutas-panel",
  configureServer: (server) => void server.middlewares.use(reescribir),
  configurePreviewServer: (server) => void server.middlewares.use(reescribir),
};

/** En desarrollo no hay servidor que inyecte la marca (RN-08.12): se usan los valores por defecto de la demo. */
const marcaDev: Plugin = {
  name: "marca-dev",
  apply: "serve",
  transformIndexHtml: (html) =>
    html.replace("<!--marca-->", "").replace(/\{\{empresa\}\}/g, "Materiales Horizonte").replace(/\{\{agente\}\}/g, "Paula"),
};

export default defineConfig({
  plugins: [rutasPanel, marcaDev],
  server: {
    host: true, // accesible desde la red local (celular)
    port: 5173,
    // túneles rápidos de Cloudflare para probar en celular (el subdominio cambia en cada arranque)
    allowedHosts: [".trycloudflare.com"],
    proxy: {
      "/api": target,
      "/session": target,
      "/health": target,
      "^/c/": target, // página pública de la cotización (SPEC-05); como regex para no atrapar /cualquier-c
      "/ws": { target, ws: true },
    },
  },
  build: {
    rollupOptions: { input: pages.map((f) => resolve(import.meta.dirname, f)) },
  },
});
