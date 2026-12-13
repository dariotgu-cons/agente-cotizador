# Paula — agente cotizadora por voz

Demo de Materiales Horizonte. Ver `CLAUDE.md` y `docs/`.

## Arranque
```
pnpm install
pnpm dev        # http://localhost:3000
pnpm typecheck
pnpm test
```
Copia `.env.example` a `.env` y completa las variables.

## Producción (Railway)
Un solo servicio: `pnpm build` compila la web y `pnpm start` levanta el servidor, que la entrega junto con la API y `/ws`. Railway usa `Dockerfile` y `railway.json`, con `/health` como healthcheck.

1. En Railway: New Project > Deploy from GitHub repo, rama `main`, con deploy automático. Deja vacíos Build Command y Start Command del servicio.
2. Variables: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_TEXT_MODEL`, `ADMIN_PASSWORD_HASH` (`pnpm admin:hash`), `SESSION_SECRET`, `PUBLIC_BASE_URL`. `PORT` la pone Railway.
3. Settings > Networking > Generate Domain y usa esa URL `https://...` en `PUBLIC_BASE_URL`.
4. Una sola réplica: las sesiones viven en memoria.
5. Las migraciones y el seed no corren en el deploy: `pnpm db:migrate` y `pnpm db:seed` desde tu equipo.
