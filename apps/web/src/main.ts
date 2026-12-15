import { MicDeniedError } from "./audio/capture.js";
import { VoiceClient, type ServerEvent } from "./ws.js";
import { AGENTE } from "./marca.js";
import {
  type CotizacionVista,
  type UiState,
  ESTADO_TEXTO,
  VISOR_REPOSO,
  visorTrasCotizacion,
  visorTrasSugerencias,
  RESALTE_MS,
  TEXTO_ASESORA,
  TEXTO_CONFIRMAR,
  TEXTO_SILENCIADO,
  TEXTO_SOLO_TEXTO,
  esRechazo,
  esCorreoValido,
  lineasCambiadas,
  parseCotizacion,
  parseTarjetas,
  vistaMicrofono,
} from "./ui/model.js";
import { renderLineas, renderResumen, renderTotales, renderVisor } from "./ui/render.js";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const el = {
  orbe: $("orbe"),
  estado: $("estado"),
  aviso: $("aviso"),
  mensaje: $("mensaje"),
  ayudaMic: $("ayuda-mic"),
  hablar: $("btn-hablar"),
  reintentar: $("btn-reintentar"),
  nueva: $("btn-nueva"),
  terminar: $("btn-terminar"),
  ver: $("btn-ver") as unknown as HTMLAnchorElement,
  controles: $("controles"),
  mic: $<HTMLButtonElement>("btn-mic"),
  micTexto: $("mic-texto"),
  escribir: $("btn-escribir"),
  asesora: $<HTMLButtonElement>("btn-asesora"),
  asesoraTexto: $("asesora-texto"),
  formTexto: $<HTMLFormElement>("form-texto"),
  texto: $<HTMLInputElement>("texto"),
  confirmacion: $("confirmacion"),
  resumen: $("resumen"),
  confirmar: $("btn-confirmar"),
  formCorreo: $<HTMLFormElement>("form-correo"),
  correo: $<HTMLInputElement>("correo"),
  correoError: $("correo-error"),
  correoVisto: $("correo-guardado"),
  correoValor: $("correo-valor"),
  corregir: $("btn-corregir"),
  tarjetas: $("tarjetas"),
  total: $("total"),
  vacia: $("vacia"),
  lineas: $("lineas"),
  desglose: $("desglose"),
};

let client: VoiceClient | null = null;
let cotizacion: CotizacionVista | null = null;
let correoGuardado: string | null = null;
let terminando = false;
let resalteTimer: ReturnType<typeof setTimeout> | undefined;
let hablandoTimer: ReturnType<typeof setTimeout> | undefined;
let escribiendo = false;
let porConfirmar = false;
let asesoraPedida = false;
let visor = VISOR_REPOSO;

let estadoActual: UiState = "inicio";

const enCurso = (): boolean => estadoActual === "conectando" || estadoActual === "escuchando" || estadoActual === "hablando";

/** Barra de la conversación: micrófono, teclado y asesora (RN-03.20, RN-03.24, RN-03.26). */
function pintarControles(): void {
  const activo = enCurso();
  const sinMic = client?.micError != null;
  const silenciado = client?.muted === true;
  const mic = vistaMicrofono(sinMic, silenciado);
  el.controles.hidden = !activo;
  el.mic.disabled = client?.canMute !== true;
  el.mic.dataset.silenciado = String(mic.apagado);
  el.micTexto.textContent = mic.texto;
  el.escribir.setAttribute("aria-expanded", String(escribiendo));
  el.formTexto.hidden = !activo || !escribiendo;
  el.asesora.disabled = asesoraPedida || client?.ready !== true;
  el.asesoraTexto.textContent = asesoraPedida ? "Asesora solicitada" : "Hablar con una asesora";
  const escuchando = estadoActual === "escuchando";
  el.orbe.dataset.reposo = String(escuchando && mic.apagado);
  el.estado.textContent =
    escuchando && sinMic ? TEXTO_SOLO_TEXTO : escuchando && silenciado ? TEXTO_SILENCIADO : ESTADO_TEXTO[estadoActual];
}

/** Resumen con "Confirmar cotización" cuando Paula pide el sí (RN-04.18). */
function pintarConfirmacion(): void {
  const visible = enCurso() && porConfirmar && cotizacion !== null;
  const aparece = visible && el.confirmacion.hidden;
  el.confirmacion.hidden = !visible;
  if (visible) el.resumen.innerHTML = renderResumen(cotizacion!);
  if (aparece) el.confirmacion.scrollIntoView({ block: "nearest" });
}

/** Vuelve a "escuchando" cuando termina de sonar lo encolado. */
function esperarFinDeAudio(): void {
  clearTimeout(hablandoTimer);
  hablandoTimer = setTimeout(() => {
    if (!client || estadoActual !== "hablando") return;
    if (client.player.playing) esperarFinDeAudio();
    else setEstado("escuchando");
  }, 400);
}

function setEstado(s: UiState, mensaje?: string): void {
  estadoActual = s;
  el.orbe.dataset.estado = s;
  const activo = enCurso();
  el.hablar.hidden = s !== "inicio";
  el.aviso.hidden = s !== "inicio" && s !== "fin"; // antes de cada sesión (RN-03.4)
  el.nueva.hidden = s !== "fin";
  el.terminar.hidden = !activo;
  el.reintentar.hidden = s !== "error";
  if (!activo) el.formCorreo.hidden = true;
  el.corregir.hidden = !activo;
  if (s === "fin" || s === "error") el.ayudaMic.hidden = true;
  el.mensaje.hidden = !mensaje;
  el.mensaje.textContent = mensaje ?? "";
  pintarControles();
  pintarConfirmacion();
}

function pintarCotizacion(resaltadas: ReadonlySet<string>): void {
  if (!cotizacion) return;
  const t = renderTotales(cotizacion);
  el.total.innerHTML = t.total;
  el.vacia.hidden = cotizacion.lineas.length > 0;
  el.lineas.innerHTML = renderLineas(cotizacion, resaltadas);
  el.desglose.innerHTML = cotizacion.lineas.length ? t.desglose : "";
}

function pintarVisor(): void {
  el.tarjetas.innerHTML = renderVisor(visor);
}

function onEvent(e: ServerEvent): void {
  switch (e.type) {
    case "ready":
      setEstado("escuchando");
      break;
    case "audio":
      if (estadoActual !== "hablando") setEstado("hablando");
      esperarFinDeAudio();
      break;
    case "transcript":
      // la conversación no se muestra (RN-03.24); solo sirve para retirar la confirmación
      if (e.role === "user" && typeof e.text === "string" && esRechazo(e.text)) {
        porConfirmar = false;
        pintarConfirmacion();
      }
      break;
    case "interrupted":
      setEstado("escuchando");
      break;
    case "productos_sugeridos":
      visor = visorTrasSugerencias(visor, parseTarjetas(e.productos));
      pintarVisor();
      break;
    case "cotizacion_actualizada": {
      const next = parseCotizacion(e.cotizacion);
      const cambiadas = new Set(lineasCambiadas(cotizacion, next));
      visor = visorTrasCotizacion(visor, cotizacion, next);
      pintarVisor();
      cotizacion = next;
      pintarCotizacion(cambiadas);
      el.lineas.querySelector(".linea--resaltada")?.scrollIntoView({ block: "nearest" });
      porConfirmar = e.confirmar === true;
      pintarConfirmacion();
      clearTimeout(resalteTimer);
      resalteTimer = setTimeout(() => pintarCotizacion(new Set()), RESALTE_MS);
      break;
    }
    case "correo_guardado":
      if (typeof e.correo !== "string") break;
      correoGuardado = e.correo;
      el.correoValor.textContent = e.correo;
      el.formCorreo.hidden = true;
      el.correoVisto.hidden = false;
      el.correoVisto.scrollIntoView({ block: "nearest" });
      break;
    case "pedir_correo":
      el.correoVisto.hidden = true;
      el.formCorreo.hidden = false;
      el.formCorreo.scrollIntoView({ block: "nearest" });
      el.correo.focus();
      break;
    case "cotizacion_finalizada":
      porConfirmar = false;
      pintarConfirmacion();
      if (typeof e.url === "string") {
        el.ver.href = e.url;
        el.ver.hidden = false;
      }
      break;
    case "error":
      el.mensaje.hidden = false;
      el.mensaje.textContent = typeof e.message === "string" ? e.message : "Ocurrió un error.";
      break;
    case "fin":
      void finalizarTrasDespedida();
      break;
  }
}

function finalizar(): void {
  terminando = true;
  client?.stop();
  client = null;
  setEstado("fin");
}

/** El servidor cerró la sesión: la pantalla termina cuando Paula acaba de despedirse (RN-03.6). */
async function finalizarTrasDespedida(): Promise<void> {
  const c = client;
  if (!c) return;
  terminando = true; // el cierre del socket que sigue no es un error
  clearTimeout(hablandoTimer);
  pintarControles();
  await c.drain();
  if (client === c) finalizar(); // "Terminar" pudo adelantarse
}

/** Borra lo de la conversación anterior, incluido su enlace (T-2.8). */
function limpiarPantalla(): void {
  clearTimeout(resalteTimer);
  clearTimeout(hablandoTimer);
  cotizacion = null;
  correoGuardado = null;
  visor = VISOR_REPOSO;
  escribiendo = false;
  el.ver.hidden = true;
  el.ver.href = "#";
  el.formCorreo.hidden = true;
  el.correo.value = "";
  el.correoError.hidden = true;
  el.correoVisto.hidden = true;
  el.correoValor.textContent = "";
  el.texto.value = "";
  el.vacia.hidden = false;
  el.lineas.innerHTML = "";
  el.desglose.innerHTML = "";
  el.total.innerHTML = "$0.00";
  pintarVisor();
}

async function iniciar(): Promise<void> {
  el.ayudaMic.hidden = true;
  terminando = false;
  porConfirmar = false;
  asesoraPedida = false;
  const c = new VoiceClient({
    onEvent,
    onClose: () => {
      if (!terminando && client === c) setEstado("error");
    },
  });
  client = c;
  setEstado("conectando");
  /** La sesión no llegó a abrirse; nada que hacer si "Terminar" se adelantó. */
  const abandonar = (mensaje: string): void => {
    if (client !== c) return;
    client = null;
    c.discard();
    setEstado("inicio", mensaje);
  };
  // El micrófono va primero, aún en el gesto del usuario: Paula saluda en cuanto se abre /ws (CA-03.1).
  try {
    await c.prepare();
  } catch {
    abandonar("No se pudo preparar el audio. Intenta de nuevo.");
    return;
  }
  if (client !== c) return;
  // El token se pide después del permiso: caduca en 60 s y el cliente puede tardar en contestar (T-2.1).
  let token: string;
  try {
    const res = await fetch("/session", { method: "POST" });
    const body = (await res.json()) as { token?: string; mensaje?: string };
    if (!res.ok || !body.token) {
      abandonar(body.mensaje ?? "No se pudo iniciar la sesión. Intenta de nuevo.");
      return;
    }
    token = body.token;
  } catch {
    abandonar("No se pudo iniciar la sesión. Intenta de nuevo.");
    return;
  }
  if (client !== c) return;
  limpiarPantalla(); // solo con la sesión concedida: si se rechaza, el enlace anterior sigue ahí
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  try {
    await c.start(`${proto}//${location.host}/ws?token=${encodeURIComponent(token)}`);
  } catch (err) {
    if (client !== c) return;
    client = null; // el cierre del socket suelta audio y micrófono, tras el tono de error (RN-03.22)
    setEstado("inicio", err instanceof Error ? err.message : `No se pudo conectar con ${AGENTE}.`);
    return;
  }
  if (client !== c) return;
  if (c.micError) seguirPorTexto(c.micError);
  else pintarControles(); // "ready" pudo llegar antes de que se concediera el micrófono
}

/** Sin micrófono la conversación sigue por texto (RN-03.17, RN-03.24). */
function seguirPorTexto(error: Error): void {
  escribiendo = true;
  setEstado(estadoActual);
  el.ayudaMic.hidden = !(error instanceof MicDeniedError);
  el.texto.focus();
}

el.hablar.addEventListener("click", () => void iniciar());
el.reintentar.addEventListener("click", () => void iniciar());
el.nueva.addEventListener("click", () => void iniciar());
el.terminar.addEventListener("click", finalizar);
el.mic.addEventListener("click", () => {
  if (!client) return;
  client.setMuted(!client.muted);
  pintarControles();
});
el.asesora.addEventListener("click", () => {
  if (!client?.sendTexto(TEXTO_ASESORA)) return;
  asesoraPedida = true;
  pintarControles();
});
el.escribir.addEventListener("click", () => {
  escribiendo = !escribiendo;
  pintarControles();
  if (escribiendo) el.texto.focus();
});
el.formTexto.addEventListener("submit", (ev) => {
  ev.preventDefault();
  // si la sesión aún no está lista, el texto se queda en el campo
  if (client?.sendTexto(el.texto.value)) el.texto.value = "";
});
el.confirmar.addEventListener("click", () => {
  if (!client?.sendTexto(TEXTO_CONFIRMAR)) return;
  porConfirmar = false;
  pintarConfirmacion();
});
el.formCorreo.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const valor = el.correo.value.trim();
  if (!esCorreoValido(valor)) {
    el.correoError.hidden = false;
    return;
  }
  el.correoError.hidden = true;
  client?.sendCorreo(valor);
  el.formCorreo.hidden = true; // el servidor lo devuelve como correo_guardado
});
el.corregir.addEventListener("click", () => {
  el.correo.value = correoGuardado ?? "";
  el.correoVisto.hidden = true;
  el.formCorreo.hidden = false;
  el.correo.focus();
});
// una imagen que no carga deja a la vista su marcador (RN-04.21); "error" no burbujea, de ahí la captura
document.addEventListener(
  "error",
  (ev) => {
    if (ev.target instanceof HTMLImageElement) ev.target.remove();
  },
  true,
);
pintarVisor();
pintarControles();
