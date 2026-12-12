import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const target = `http://localhost:${process.env.PORT ?? 3000}`;
const pages = ["index.html", "admin.html"].filter((f) => existsSync(resolve(import.meta.dirname, f)));

export default defineConfig({
  server: {
    host: true, // accesible desde la red local (celular)
    port: 5173,
    // túneles rápidos de Cloudflare para probar en celular (el subdominio cambia en cada arranque)
    allowedHosts: [".trycloudflare.com"],
    proxy: {
      "/session": target,
      "/health": target,
      "/ws": { target, ws: true },
    },
  },
  build: {
    rollupOptions: { input: pages.map((f) => resolve(import.meta.dirname, f)) },
  },
});
