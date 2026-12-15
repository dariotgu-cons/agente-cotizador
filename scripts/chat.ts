// `pnpm chat`: conversación por texto con Paula usando las tools reales y Supabase.
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { mensajes } from "../packages/db/src/schema.js";
import { createDb } from "../packages/db/src/client.js";
import { cargarVertical } from "../packages/vertical/src/index.js";
import {
  buildSystemPrompt, createCatalogoRepo, createCotizacionRepo, createTextAgent, cargarConfig, cargarReglas, crearConversacion, leerCorreoValido, fechaEnZona,
} from "../packages/agent/src/index.js";

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_TEXT_MODEL;
const databaseUrl = process.env.DATABASE_URL;
if (!apiKey || !model || !databaseUrl) {
  console.error("Faltan GEMINI_API_KEY, GEMINI_TEXT_MODEL o DATABASE_URL en .env");
  process.exit(1);
}

const vertical = cargarVertical(process.env.VERTICAL ?? "construccion");
const { db, sql } = createDb(databaseUrl);
const rl = createInterface({ input: stdin, output: stdout });

try {
  const cfg = await cargarConfig(db);
  /** YYYY-MM-DD en la zona horaria de la instancia (RN-10.7). */
  const hoy = () => fechaEnZona(cfg.zona_horaria);
  const conversacionId = await crearConversacion(db);
  const deps = {
    conversacionId,
    catalogo: createCatalogoRepo(db),
    cotizaciones: createCotizacionRepo(db, { iva_pct: cfg.iva_pct ?? "0.13", moneda: cfg.moneda, impuesto_nombre: cfg.impuesto_nombre, hoy }),
    reglas: () => cargarReglas(db),
    config: {
      iva_pct: cfg.iva_pct ?? "0.13",
      moneda: cfg.moneda,
      impuesto_nombre: cfg.impuesto_nombre,
      max_lineas: Number(cfg.max_lineas ?? 20),
      max_alternativas_agotado: Number(cfg.max_alternativas_agotado ?? 2),
      vigencia_dias: Number(cfg.vigencia_dias ?? 15),
      public_base_url: process.env.PUBLIC_BASE_URL ?? "http://localhost:3000",
    },
    hoy,
    maxResultados: Number(cfg.max_resultados_busqueda ?? 5),
    atributos: vertical.config.catalogo.atributos,
    codigosAlternos: vertical.config.modulos.codigos_alternos,
    plazoEntrega: vertical.config.modulos.plazo_entrega,
    solicitarCorreo: () =>
      leerCorreoValido(
        () => rl.question("[campo de correo en pantalla] Escribe tu correo (vacío para omitir): "),
        (m) => console.log(`[campo de correo en pantalla] ${m}`),
      ),
    productos: createCatalogoRepo(db),
  };

  const agent = createTextAgent({
    apiKey,
    model,
    deps,
    systemPrompt: buildSystemPrompt({
      nombre_empresa: cfg.nombre_empresa ?? vertical.config.marca.nombre_empresa,
      agente_nombre: vertical.config.agente.nombre,
      estilo_venta: vertical.config.agente.estilo_venta,
      dominio: vertical.dominio,
      modulos: vertical.config.modulos,
      max_lineas: deps.config.max_lineas,
      max_alternativas_agotado: deps.config.max_alternativas_agotado,
      moneda: cfg.moneda,
      impuesto_nombre: cfg.impuesto_nombre,
    }),
    onEvent: async (e) => {
      await db.insert(mensajes).values({
        conversacionId,
        rol: e.rol,
        contenido: e.contenido ?? null,
        tool: e.tool ?? null,
        datos: e.datos ?? null,
      });
      if (e.rol === "tool" && process.env.CHAT_DEBUG) console.log(`  [tool ${e.tool}]`, JSON.stringify(e.datos));
    },
  });

  console.log(`Conversación ${conversacionId}. Escribe "salir" para terminar.\n`);
  console.log(`Paula: ${await agent.enviar("Hola")}\n`);
  for (;;) {
    const texto = (await rl.question("Tú: ")).trim();
    if (texto === "") continue;
    if (texto.toLowerCase() === "salir") break;
    console.log(`\nPaula: ${await agent.enviar(texto)}\n`);
  }
} finally {
  rl.close();
  await sql.end();
}
