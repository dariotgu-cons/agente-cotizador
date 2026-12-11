# FASE 0 — Base del repo

Meta: `pnpm dev` levanta servidor y web vacíos; CI en verde.

## T-0.1 Esqueleto del monorepo
- Specs: plan (estructura de carpetas), DEC-03
- Archivos: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `apps/server`, `apps/web`, `packages/agent`, `packages/db`, `scripts/`, `.gitignore`, `.env.example`, `README.md`
- Hecho cuando: `pnpm install && pnpm dev` muestra una página "Paula — en construcción" servida por Fastify; `pnpm typecheck` pasa.

## T-0.2 Configuración y salud
- Specs: CLAUDE.md (variables de entorno)
- Archivos: `apps/server/src/config.ts`, `routes/health.ts`
- Hecho cuando: el servidor no arranca si falta una variable obligatoria (mensaje claro); `GET /health` responde `ok`.

## T-0.3 CI
- Archivos: `.github/workflows/ci.yml`
- Hecho cuando: cada PR corre `pnpm typecheck` y `pnpm test` y queda en verde.
