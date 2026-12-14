// Productos, tramos e inventario del panel (T-3.2). Las rutas heredan la sesión obligatoria de index.ts.
// Contrato de SPEC-07: errores de validación con 422 y `{ errores: { campo: mensaje } }`.
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  cargarConfig, estadoInventario, normalizarCodigo, IMPUESTO_POR_DEFECTO, MONEDA_POR_DEFECTO, normalizar, ZONA_HORARIA_POR_DEFECTO,
} from "@paula/agent";
import type { AtributoDef } from "@paula/agent";
import { createProductosAdminRepo, type ProductoAdmin, type Tramo } from "@paula/db";
import { marcaDeConfig, type Marca } from "../../marca.js";
import type { AdminContext } from "./index.js";

/** Decimal de hasta 2 posiciones que cabe en numeric(12,2). */
const DECIMAL = /^-?\d{1,10}(\.\d{1,2})?$/;

/** Céntimos enteros: la aritmética nunca pasa por flotantes. */
function aCentesimas(s: string): bigint {
  const negativo = s.startsWith("-");
  const [ent = "0", dec = ""] = s.replace("-", "").split(".");
  const v = BigInt(ent) * 100n + BigInt(dec.padEnd(2, "0"));
  return negativo ? -v : v;
}

function deCentesimas(v: bigint): string {
  const s = v.toString().padStart(3, "0");
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

const MAXIMO = aCentesimas("9999999999.99");

/** Acepta "10.25" o 10.25 y lo deja como string canónico con 2 decimales. */
const decimal = z
  .union([z.string().trim(), z.number()], { error: "Escribe un número." })
  .transform(String)
  .pipe(z.string().regex(DECIMAL, "Escribe un número con máximo 2 decimales."))
  .transform((s) => (s.startsWith("-") ? `-${deCentesimas(-aCentesimas(s))}` : deCentesimas(aCentesimas(s))));

const positivo = decimal.refine((s) => aCentesimas(s) > 0n, "Debe ser mayor que 0.");
const noNegativo = decimal.refine((s) => aCentesimas(s) >= 0n, "No puede ser negativo.");

const texto = (max: number) =>
  z
    .string({ error: "Este campo es obligatorio." })
    .trim()
    .min(1, "Este campo es obligatorio.")
    .max(max, `Máximo ${max} caracteres.`);

/** Sin vacíos ni repetidos (sin distinguir mayúsculas ni acentos, como la búsqueda, RN-01.7). */
const sinonimos = z
  .array(z.string().trim().max(80, "Cada sinónimo admite máximo 80 caracteres."), { error: "Escribe una lista de sinónimos." })
  .max(50, "Máximo 50 sinónimos.")
  .transform((lista) => lista.filter((s, i) => s && lista.findIndex((o) => normalizar(o) === normalizar(s)) === i));

/** RN-08.17: lista de texto sin vacíos ni repetidos. */
const codigos = z
  .array(z.string().trim().max(60, "Cada código admite máximo 60 caracteres."), { error: "Escribe una lista de códigos." })
  .max(50, "Máximo 50 códigos.")
  .transform((lista) => lista.filter((s, i) => s && lista.findIndex((o) => normalizarCodigo(o) === normalizarCodigo(s)) === i));

/** Valores crudos; se validan contra los atributos declarados por el paquete (RN-08.16). */
const atributosCrudos = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]), { error: "Envía los atributos como objeto." });

type Atributos = Record<string, string | number | boolean>;

/** Misma validación que el CSV del paquete (loader.ts): texto libre, número `-?\d+(\.\d+)?`, booleano. Vacío = sin valor. */
export function validarAtributos(
  defs: AtributoDef[],
  crudos: Atributos,
): { valor: Atributos } | { errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const valor: Atributos = {};
  const claves = new Set(defs.map((d) => d.clave));
  for (const k of Object.keys(crudos)) if (!claves.has(k)) errores[`atributos.${k}`] = "Este atributo no existe en el catálogo.";
  for (const d of defs) {
    const v = crudos[d.clave];
    const campo = `atributos.${d.clave}`;
    if (v === undefined || (typeof v === "string" && v.trim() === "")) continue;
    if (d.tipo === "texto") {
      if (typeof v !== "string") errores[campo] = "Escribe texto.";
      else if (v.trim().length > 200) errores[campo] = "Máximo 200 caracteres.";
      else valor[d.clave] = v.trim();
    } else if (d.tipo === "numero") {
      const s = String(v).trim();
      if (typeof v === "boolean" || !/^-?\d+(\.\d+)?$/.test(s)) errores[campo] = "Escribe un número.";
      else valor[d.clave] = Number(s);
    } else if (typeof v !== "boolean") errores[campo] = "Debe ser sí o no.";
    else valor[d.clave] = v;
  }
  return Object.keys(errores).length ? { errores } : { valor };
}

const campos = {
  nombre: texto(160),
  descripcion: z
    .string()
    .trim()
    .max(1000, "Máximo 1000 caracteres.")
    .nullable()
    .transform((v) => v || null),
  categoria: texto(80),
  unidad: texto(20),
  precio_base: positivo,
  cantidad_minima: positivo,
  multiplo: positivo,
  permite_decimal: z.boolean({ error: "Debe ser sí o no." }),
  sinonimos,
  codigos,
  atributos: atributosCrudos,
  activo: z.boolean({ error: "Debe ser sí o no." }),
  existencia_minima: noNegativo,
};

const altaSchema = z.strictObject({
  ...campos,
  sku: z
    .string({ error: "Este campo es obligatorio." })
    .regex(/^[A-Z]{3}-\d{3}$/, "Usa el formato CAT-NNN, por ejemplo CEM-001."),
  descripcion: campos.descripcion.default(null),
  cantidad_minima: campos.cantidad_minima.default("1.00"),
  multiplo: campos.multiplo.default("1.00"),
  permite_decimal: campos.permite_decimal.default(false),
  sinonimos: campos.sinonimos.default([]),
  codigos: campos.codigos.default([]),
  atributos: campos.atributos.default({}),
  activo: campos.activo.default(true),
  existencia: noNegativo.default("0.00"),
  existencia_minima: campos.existencia_minima.default("10.00"),
});

const edicionSchema = z.strictObject(campos).partial();

const tramoSchema = z
  .strictObject({
    cantidad_min: positivo,
    porcentaje: decimal.refine(
      (s) => aCentesimas(s) >= 1n && aCentesimas(s) <= 5000n,
      "El porcentaje va de 0.01 a 50.",
    ),
    activa: z.boolean().default(true),
    vigente_desde: z.iso.date("Fecha inválida (AAAA-MM-DD).").nullable().default(null),
    vigente_hasta: z.iso.date("Fecha inválida (AAAA-MM-DD).").nullable().default(null),
  })
  .refine((t) => !t.vigente_desde || !t.vigente_hasta || t.vigente_desde <= t.vigente_hasta, {
    path: ["vigente_hasta"],
    message: "Debe ser igual o posterior al inicio.",
  });

const tramosSchema = z.strictObject({
  tramos: z
    .array(tramoSchema, { error: "Envía la lista de tramos." })
    .max(20, "Máximo 20 tramos.")
    .superRefine((lista, ctx) => {
      const vistos = new Set<string>();
      lista.forEach((t, i) => {
        if (vistos.has(t.cantidad_min)) {
          ctx.addIssue({ code: "custom", path: [i, "cantidad_min"], message: "Ya hay un tramo con esta cantidad." });
        }
        vistos.add(t.cantidad_min);
      });
    }),
});

const ajusteSchema = z.strictObject({
  modo: z.enum(["fijar", "sumar"], { error: "Elige fijar o sumar." }),
  cantidad: decimal,
  motivo: texto(200),
});

/** Los formularios mandan "" cuando no hay filtro. */
const opcional = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === "" ? undefined : v), s.optional());

const filtrosSchema = z.object({
  q: opcional(z.string().trim().max(100)),
  categoria: opcional(z.string().trim().max(80)),
  estado: opcional(z.enum(["agotado", "bajo", "disponible"])),
  activo: opcional(z.enum(["true", "false"])),
});

function erroresDe(error: z.ZodError): Record<string, string> {
  const errores: Record<string, string> = {};
  for (const i of error.issues) {
    if (i.code === "unrecognized_keys") {
      for (const k of i.keys) errores[[...i.path, k].join(".")] ??= "Este campo no se puede modificar aquí.";
    } else errores[i.path.join(".") || "general"] ??= i.message;
  }
  return errores;
}

const invalido = (reply: FastifyReply, errores: Record<string, string>) => reply.code(422).send({ errores });
const noEncontrado = (reply: FastifyReply) => reply.code(404).send({ error: "no_encontrado" });

const vista = (p: ProductoAdmin) => ({ ...p, estado: estadoInventario(p.existencia, p.existencia_minima) }); // RN-06.2

const vistaTramos = (tramos: Tramo[]) =>
  [...tramos]
    .sort((a, b) => Number(a.cantidad_min) - Number(b.cantidad_min))
    .map(({ pct, cantidad_min, ...t }) => {
      // pct es numeric(5,4): 0.0500 → "5.00" %.
      const [ent = "0", dec = ""] = pct.split(".");
      const porcentaje = deCentesimas(BigInt(ent + dec.padEnd(4, "0").slice(0, 4)));
      return { cantidad_min, porcentaje, ...t };
    });

/** Porcentaje "5.00" → fracción "0.0500". */
function aFraccion(porcentaje: string): string {
  const s = aCentesimas(porcentaje).toString().padStart(5, "0");
  return `${s.slice(0, -4)}.${s.slice(-4)}`;
}

const avisoSinonimos = (agente: string) =>
  `Agrega al menos un sinónimo para que ${agente} reconozca el producto cuando lo pidan de otra forma.`;
const avisos = (p: ProductoAdmin, agente: string): Record<string, string> =>
  p.sinonimos.length ? {} : { sinonimos: avisoSinonimos(agente) };

type ConSku = { Params: { sku: string } };

/** Marca de la instancia (RN-08.12); los valores por defecto solo aplican sin base o sin claves. */
export const marcaAdmin = async (context: AdminContext): Promise<Marca> =>
  marcaDeConfig(context.db ? await cargarConfig(context.db) : {});

export const nombreEmpresa = async (context: AdminContext): Promise<string> =>
  (await marcaAdmin(context)).nombre_empresa;

/** Moneda, impuesto y zona horaria de la instancia (SPEC-10); la moneda es de solo lectura en el panel (RN-10.3). */
export const regionConfig = async (context: AdminContext) => {
  const cfg = context.db ? await cargarConfig(context.db) : {};
  return {
    moneda: cfg.moneda ?? MONEDA_POR_DEFECTO,
    impuesto_nombre: cfg.impuesto_nombre ?? IMPUESTO_POR_DEFECTO,
    zona_horaria: cfg.zona_horaria ?? ZONA_HORARIA_POR_DEFECTO,
  };
};

export function productosRoutes(context: AdminContext) {
  return async (app: FastifyInstance): Promise<void> => {
    const repo = context.productos ?? (context.db ? createProductosAdminRepo(context.db) : undefined);
    if (!repo) return; // sin base de datos no hay catálogo que administrar

    const unidadInvalida = async (unidad: string | undefined) => {
      if (unidad === undefined) return null;
      const permitidas = await repo.unidadesPermitidas();
      return permitidas.includes(unidad) ? null : `Unidad no permitida. Usa: ${permitidas.join(", ")}.`;
    };

    app.get("/productos", async (req, reply) => {
      const filtros = filtrosSchema.safeParse(req.query);
      if (!filtros.success) return invalido(reply, erroresDe(filtros.error));
      const { q, categoria, estado, activo } = filtros.data;
      const [todos, unidades, nombre_empresa] = await Promise.all([
        repo.listar(),
        repo.unidadesPermitidas(),
        nombreEmpresa(context),
      ]);
      const consulta = q ? normalizar(q) : null;
      const cat = categoria ? normalizar(categoria) : null;
      const lista = todos
        .map(vista)
        .filter(
          (p) =>
            (!consulta || normalizar(p.sku).includes(consulta) || normalizar(p.nombre).includes(consulta)) &&
            (!cat || normalizar(p.categoria) === cat) &&
            (!estado || p.estado === estado) &&
            (!activo || p.activo === (activo === "true")),
        )
        .sort((a, b) => a.sku.localeCompare(b.sku));
      const categorias = [...new Set(todos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, "es"));
      const { moneda, impuesto_nombre } = await regionConfig(context);
      return {
        productos: lista, categorias, unidades, nombre_empresa, moneda, impuesto_nombre,
        atributos_def: context.atributos ?? [], codigos_alternos: context.codigosAlternos ?? false,
      };
    });

    app.post("/productos", async (req, reply) => {
      const body = altaSchema.safeParse(req.body ?? {});
      if (!body.success) return invalido(reply, erroresDe(body.error));
      const unidad = await unidadInvalida(body.data.unidad);
      if (unidad) return invalido(reply, { unidad });
      const atr = validarAtributos(context.atributos ?? [], body.data.atributos);
      if ("errores" in atr) return invalido(reply, atr.errores);
      const creado = await repo.crear({ ...body.data, atributos: atr.valor });
      if (!creado) return invalido(reply, { sku: "Ya existe un producto con este SKU." });
      return reply.code(201).send({ producto: vista(creado), avisos: avisos(creado, (await marcaAdmin(context)).agente_nombre) });
    });

    app.get<ConSku>("/productos/:sku", async (req, reply) => {
      const { sku } = req.params;
      const [producto, tramos, historial] = await Promise.all([repo.obtener(sku), repo.tramos(sku), repo.historial(sku)]);
      if (!producto) return noEncontrado(reply);
      return { producto: vista(producto), tramos: vistaTramos(tramos), historial };
    });

    app.patch<ConSku>("/productos/:sku", async (req, reply) => {
      const { sku } = req.params;
      let datos = req.body ?? {};
      // El formulario puede reenviar el SKU sin cambios; cambiarlo no se permite (RN-07.7).
      if (typeof datos === "object" && "sku" in datos && datos.sku === sku) {
        const { sku: _igual, ...resto } = datos;
        datos = resto;
      }
      const body = edicionSchema.safeParse(datos);
      if (!body.success) return invalido(reply, erroresDe(body.error));
      const unidad = await unidadInvalida(body.data.unidad);
      if (unidad) return invalido(reply, { unidad });
      let cambios = body.data;
      if (cambios.atributos) {
        const atr = validarAtributos(context.atributos ?? [], cambios.atributos);
        if ("errores" in atr) return invalido(reply, atr.errores);
        cambios = { ...cambios, atributos: atr.valor };
      }
      const actualizado = await repo.actualizar(sku, cambios);
      if (!actualizado) return noEncontrado(reply);
      return { producto: vista(actualizado), avisos: avisos(actualizado, (await marcaAdmin(context)).agente_nombre) };
    });

    app.put<ConSku>("/productos/:sku/tramos", async (req, reply) => {
      const body = tramosSchema.safeParse(req.body ?? {});
      if (!body.success) return invalido(reply, erroresDe(body.error));
      const tramos = body.data.tramos
        .map(({ porcentaje, ...t }) => ({ ...t, pct: aFraccion(porcentaje) }))
        .sort((a, b) => Number(a.cantidad_min) - Number(b.cantidad_min));
      if (!(await repo.reemplazarTramos(req.params.sku, tramos))) return noEncontrado(reply);
      return { tramos: vistaTramos(tramos) };
    });

    app.post<ConSku>("/productos/:sku/ajustes", async (req, reply) => {
      const body = ajusteSchema.safeParse(req.body ?? {});
      if (!body.success) return invalido(reply, erroresDe(body.error));
      const { modo, cantidad, motivo } = body.data;
      const r = await repo.ajustar(req.params.sku, motivo, (actual) => {
        const nueva = modo === "fijar" ? aCentesimas(cantidad) : aCentesimas(actual) + aCentesimas(cantidad);
        return nueva < 0n || nueva > MAXIMO ? null : deCentesimas(nueva); // RN-06.9
      });
      if (r === "no_encontrado") return noEncontrado(reply);
      if (r === "rechazado") return invalido(reply, { cantidad: "La existencia no puede quedar negativa ni exceder el máximo." });
      return { producto: vista(r.producto), movimiento: r.movimiento };
    });
  };
}
