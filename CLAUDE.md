# CLAUDE.md — Paula, agente cotizadora por voz

Demo de una agente de voz (Paula) que cotiza materiales de construcción para la marca ficticia "Materiales Horizonte". El cliente habla desde una página web mobile-first; el operador administra catálogo, precios, inventario e imágenes en `/admin`.

## Fuente de verdad
- Qué construir: `docs/specs/SPEC-XX-*.md`. Decisiones: `docs/decisiones.md`. Tareas: `docs/tareas/FASE-X.md`.
- Lee SOLO la tarea en curso y las specs que cita. No leas todas las specs.
- Si una spec y el código chocan, manda la spec. Si la spec es ambigua, pregunta antes de inventar.
- Cita reglas por ID (RN-02.5, CA-04.1) en commits y PRs.

## Stack (DEC-03, no cambiar)
TypeScript · Node 24 LTS · pnpm workspaces · Fastify + @fastify/websocket · Vite sin framework · Supabase Postgres + Storage · Drizzle ORM · Zod · Vitest · @google/genai (Gemini Live para voz, Gemini Flash solo para `pnpm chat`) · Railway.

## Estructura
- `apps/server` — API, WebSocket `/ws`, panel API `/api/admin/*`, página `/c/:token`, PDF
- `apps/web` — página de Paula (`index.html`) y panel (`admin.html`)
- `packages/agent` — prompt, tools, `pricing.ts`
- `packages/db` — esquema Drizzle, migraciones, seed
- `scripts/chat.ts` — probar a Paula por texto

## Comandos
- `pnpm dev` — servidor + web en modo desarrollo
- `pnpm test` / `pnpm test -- <archivo>` — pruebas (correr solo las afectadas mientras se trabaja)
- `pnpm typecheck` · `pnpm lint`
- `pnpm db:generate` · `pnpm db:migrate` · `pnpm db:seed`
- `pnpm chat` — conversación por texto con las tools reales

## Reglas duras
1. El modelo NUNCA calcula ni dicta precios: todo monto sale de `calcularCotizacion` (DEC-04, SPEC-02). Las tools ignoran cualquier precio que mande el modelo.
2. Dinero: `numeric(12,2)` en la base y aritmética decimal en código (centavos enteros o librería decimal). Nunca `number` flotante para montos.
3. Las tools nunca devuelven `existencia` al modelo, solo `estado_inventario` (RN-06.12).
4. Las llaves (Gemini, Supabase service role, `ADMIN_PASSWORD_HASH`) solo viven en el servidor. El navegador nunca habla con Gemini ni con la base.
5. Toda entrada externa (tools, API, formularios) se valida con Zod.
6. Fuera de alcance: video, cámara, análisis de imagen, WhatsApp, envío de correos (DEC-01, 02, 30). No agregarlos.
7. Correos de ejemplo y de prueba: siempre `@yopmail.com` (DEC-30).

## Convenciones
- Código e identificadores en inglés técnico salvo términos del dominio, que siguen los nombres de las specs (`cotizacion`, `productos`, `buscar_productos`).
- Textos de interfaz y de Paula en español, tuteo profesional, nunca voseo (DEC-24).
- Interfaz mobile-first desde 360 px (DEC-22).
- Sin dependencias nuevas sin justificarlas en el PR.

## Cómo trabajar una tarea
1. Rama `feat/T-X.n-nombre-corto` desde `main`.
2. Implementa solo lo que pide la tarea; si descubres algo fuera de ella, anótalo en el PR, no lo hagas.
3. Escribe primero las pruebas de los CA citados cuando sean automatizables.
4. "Hecho" = CA de la tarea en verde, `pnpm typecheck` y `pnpm test` pasan, commit y PR con los IDs.

## Variables de entorno (ver `.env.example`)
`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_TEXT_MODEL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `PUBLIC_BASE_URL`.

## Orquestación (Orca + agentes)
- Fase completa: en una sesión con Opus, `/orquestar-fase FASE-X`. El orquestador planea, espera tu "ok" y reparte.
- Agentes en `.claude/agents/`: `orquestador` (Opus), `implementador` (Sonnet, una tarea, worktree propio), `verificador` (Haiku, solo lectura y pruebas).
- Briefs entre agentes: solo IDs y rutas, nunca texto de specs ni logs.
