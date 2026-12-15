// Agente de texto con Gemini Flash y las tools reales (solo para `pnpm chat`; DEC-03).
import { GoogleGenAI, type FunctionDeclaration, type Part } from "@google/genai";
import { z } from "zod";
import { buscarProductos, buscarProductosInput, type BuscarProductosDeps } from "./tools/buscar-productos.js";
import {
  actualizarItem, actualizarItemInput, agregarItem, agregarItemInput, escalarAHumano, escalarInput, finalizarCotizacion,
  pedirCorreo, pedirCorreoInput, registrarCliente, registrarClienteInput, verCotizacion, type CotizacionDeps,
} from "./tools/cotizacion.js";
import { MONEDA_POR_DEFECTO } from "./monedas.js";
import { sinImagenes, vistaModelo } from "./vista-modelo.js";

export type ToolDeps = CotizacionDeps & BuscarProductosDeps;

interface ToolDef {
  description: string;
  schema: z.ZodType;
  run: (deps: ToolDeps, args: unknown) => Promise<unknown>;
}

export const TOOLS: Record<string, ToolDef> = {
  buscar_productos: {
    description: "Busca productos activos por nombre, sinónimo o categoría. Devuelve precio unitario y estado de inventario.",
    schema: buscarProductosInput,
    run: (d, a) => buscarProductos(d, a),
  },
  agregar_item: {
    description: "Agrega un producto a la cotización. El precio lo pone el sistema. Si ya está en la cotización, indica modo sumar o reemplazar.",
    schema: agregarItemInput,
    run: (d, a) => agregarItem(d, a),
  },
  actualizar_item: {
    description: "Cambia la cantidad de una línea; cantidad 0 la elimina.",
    schema: actualizarItemInput,
    run: (d, a) => actualizarItem(d, a),
  },
  ver_cotizacion: { description: "Devuelve las líneas y los totales actuales de la cotización. Los montos por línea (total_linea, sin IVA) solo se dicen si el cliente los pide.", schema: z.object({}), run: (d, a) => verCotizacion(d, a) },
  registrar_cliente: {
    description: "Guarda el nombre del contacto (obligatorio) y la empresa (opcional).",
    schema: registrarClienteInput,
    run: (d, a) => registrarCliente(d, a),
  },
  pedir_correo: {
    description: "Guarda el correo del cliente. Si lo dictó, pásalo en correo y queda en pantalla con un botón Corregir; sin correo (o si es inválido) abre el campo para que lo escriba.",
    schema: pedirCorreoInput,
    run: (d, a) => pedirCorreo(d, a),
  },
  finalizar_cotizacion: {
    description: "Cierra la cotización: asigna folio y enlace. Exige al menos una línea y el nombre del cliente.",
    schema: z.object({}),
    run: (d, a) => finalizarCotizacion(d, a),
  },
  escalar_a_humano: {
    description: "Pasa el caso a un asesor y guarda el motivo.",
    schema: escalarInput,
    run: (d, a) => escalarAHumano(d, a),
  },
};

export function functionDeclarations(): FunctionDeclaration[] {
  return Object.entries(TOOLS).map(([name, t]) => ({
    name,
    description: t.description,
    parametersJsonSchema: z.toJSONSchema(t.schema, { io: "input" }),
  }));
}

/** RN-10.8: las respuestas con montos llevan la moneda (ISO); el modelo no convierte nada. */
function conMoneda(salida: unknown, moneda: string): unknown {
  if (!salida || typeof salida !== "object" || Array.isArray(salida)) return salida;
  const o = salida as Record<string, unknown>;
  const llevaMontos = ["totales", "total", "total_cotizacion_con_iva", "resultados", "linea", "lineas"].some((k) => k in o);
  return llevaMontos && !("moneda" in o) ? { ...o, moneda } : salida;
}

/** Ejecuta una tool; los errores de validación vuelven al modelo como error controlado (regla dura 5). */
export async function ejecutarTool(deps: ToolDeps, name: string, args: unknown): Promise<unknown> {
  const t = TOOLS[name];
  if (!t) return { error: "tool_desconocida" };
  try {
    const salida = await t.run(deps, args ?? {});
    return conMoneda(vistaModelo(name, salida), deps.config.moneda ?? MONEDA_POR_DEFECTO);
  } catch (e) {
    if (e instanceof z.ZodError) return { error: "entrada_invalida", detalle: e.issues.map((i) => i.message) };
    return { error: "error_interno" };
  }
}

export interface TextAgentOpts {
  apiKey: string;
  model: string;
  systemPrompt: string;
  deps: ToolDeps;
  /** Observador para guardar mensajes (RN-03.19). */
  onEvent?: (e: { rol: "cliente" | "paula" | "tool"; contenido?: string; tool?: string; datos?: unknown }) => void | Promise<void>;
}

export function createTextAgent(o: TextAgentOpts) {
  const ai = new GoogleGenAI({ apiKey: o.apiKey });
  const chat = ai.chats.create({
    model: o.model,
    config: { systemInstruction: o.systemPrompt, tools: [{ functionDeclarations: functionDeclarations() }] },
  });

  return {
    async enviar(texto: string): Promise<string> {
      await o.onEvent?.({ rol: "cliente", contenido: texto });
      let res = await chat.sendMessage({ message: texto });
      for (let i = 0; i < 8 && res.functionCalls?.length; i++) {
        const partes: Part[] = [];
        for (const fc of res.functionCalls) {
          const salida = await ejecutarTool(o.deps, fc.name ?? "", fc.args);
          await o.onEvent?.({ rol: "tool", tool: fc.name, datos: { args: fc.args, salida } });
          partes.push({ functionResponse: { name: fc.name, response: { output: sinImagenes(salida) } } });
        }
        res = await chat.sendMessage({ message: partes });
      }
      const respuesta = res.text ?? "";
      await o.onEvent?.({ rol: "paula", contenido: respuesta });
      return respuesta;
    },
  };
}
