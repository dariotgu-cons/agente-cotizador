import { MicDeniedError } from "./audio/capture.js";
import { DEFAULT_MIC_MODE, loadMicMode, saveMicMode, type MicMode } from "./audio/mic-mode.js";
import { VoiceClient, type ServerEvent } from "./ws.js";
import {
  type CotizacionVista,
  type UiState,
  ESTADO_TEXTO,
  VISOR_REPOSO,
  visorTrasCotizacion,
  visorTrasSugerencias,
  RESALTE_MS,
  TEXTO_CONFIRMAR,
  TEXTO_PRESIONAR,
  TEXTO_SOLO_TEXTO,
  esRechazo,
  esCorreoValido,
  lineasCambiadas,
  modoDesdeCasilla,
  parseCotizacion,
  parseTarjetas,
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
  ptt: $<HTMLButtonElement>("btn-ptt"),
  modo: $("modo"),
  presionar: $<HTMLInputElement>("chk-presionar"),
  reintentar: $("btn-reintentar"),
  terminar: $("btn-terminar"),
  ver: $("btn-ver") as unknown as HTMLAnchorElement,
  escribir: $("btn-escribir"),
  formTexto: $<HTMLFormElement>("form-texto"),
  texto: $<HTMLInputElement>("texto"),
  confirmacion: $("confirmacion"),
  resumen: $("resumen"),
  confirmar: $("btn-confirmar"),
  formCorreo: $<HTMLFormElement>("form-correo"),
  correo: $<HTMLInputElement>("correo"),
  correoError: $("correo-error"),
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
let visor = VISOR_REPOSO;

let estadoActual: UiState = "inicio";

const enCurso = (): boolean => estadoActual === "conectando" || estadoActual === "escuchando" || estadoActual === "hablando";

/** "Prefiero escribir" está disponible durante toda la conversación (RN-03.24). */
function pintarEscritura(): void {
  el.escribir.hidden = !enCurso();
  el.escribir.setAttribute("aria-expanded", String(escribiendo));
  el.formTexto.hidden = !enCurso() || !escribiendo;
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

/** Botón, casilla y texto según el modo de micrófono (RN-03.20). */
function pintarMicrofono(): void {
  const modo: MicMode = client?.mode ?? loadMicMode() ?? DEFAULT_MIC_MODE;
  const sinMic = client?.micError != null;
  const enSesion = estadoActual === "escuchando" || estadoActual === "hablando";
  const conBoton = enSesion && !sinMic && modo === "presionar" && client?.ready === true;
  const presionado = client?.pressed === true;
  el.presionar.checked = modo === "presionar";
  el.modo.hidden = sinMic || estadoActual === "error" || estadoActual === "fin";
  el.ptt.hidden = !conBoton;
  el.ptt.setAttribute("aria-pressed", String(presionado));
  el.ptt.textContent = presionado ? "Suelta para enviar" : "Presionar para hablar";
  const reposo = conBoton && !presionado && estadoActual === "escuchando";
  const soloTexto = sinMic && estadoActual === "escuchando";
  el.orbe.dataset.reposo = String(reposo || soloTexto);
  el.estado.textContent = soloTexto ? TEXTO_SOLO_TEXTO : reposo ? TEXTO_PRESIONAR : ESTADO_TEXTO[estadoActual];
}

function presionar(): void {
  if (!client?.press()) return;
  clearTimeout(hablandoTimer);
  setEstado("escuchando");
}

function soltar(): void {
  if (!client?.pressed) return;
  void client.release();
  pintarMicrofono();
}

function setEstado(s: UiState, mensaje?: string): void {
  estadoActual = s;
  el.orbe.dataset.estado = s;
  const activo = enCurso();
  el.hablar.hidden = s !== "inicio";
  el.aviso.hidden = s !== "inicio";
  el.terminar.hidden = !activo;
  el.reintentar.hidden = s !== "error";
  if (!activo) el.formCorreo.hidden = true;
  if (s === "fin" || s === "error") el.ayudaMic.hidden = true;
  el.mensaje.hidden = !mensaje;
  el.mensaje.textContent = mensaje ?? "";
  pintarMicrofono();
  pintarEscritura();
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
    case "pedir_correo":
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
      finalizar();
      break;
  }
}

function finalizar(): void {
  terminando = true;
  client?.stop();
  client = null;
  setEstado("fin");
}

async function iniciar(): Promise<void> {
  el.ayudaMic.hidden = true;
  terminando = false;
  porConfirmar = false;
  setEstado("conectando");
  // Se pide el token y se arma /ws?token= (T-2.1). player.init() corre dentro de client.start(), aún en el gesto del usuario.
  let token: string;
  try {
    const res = await fetch("/session", { method: "POST" });
    const body = (await res.json()) as { token?: string; mensaje?: string };
    if (!res.ok || !body.token) {
      setEstado("inicio", body.mensaje ?? "No se pudo iniciar la sesión. Intenta de nuevo.");
      return;
    }
    token = body.token;
  } catch {
    setEstado("inicio", "No se pudo iniciar la sesión. Intenta de nuevo.");
    return;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const c = new VoiceClient({
    url: `${proto}//${location.host}/ws?token=${encodeURIComponent(token)}`,
    onEvent,
    onClose: () => {
      if (!terminando && client === c) setEstado("error");
    },
  });
  client = c;
  try {
    await c.start();
  } catch (err) {
    client = null;
    setEstado("inicio", err instanceof Error ? err.message : "No se pudo conectar con Paula.");
    return;
  }
  if (client === c && c.micError) seguirPorTexto(c.micError);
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
el.terminar.addEventListener("click", finalizar);
el.presionar.addEventListener("change", () => {
  const modo = modoDesdeCasilla(el.presionar.checked);
  if (client) client.setMode(modo);
  else saveMicMode(modo);
  pintarMicrofono();
});
el.ptt.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  ev.preventDefault();
  el.ptt.setPointerCapture(ev.pointerId);
  presionar();
});
for (const tipo of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) el.ptt.addEventListener(tipo, soltar);
el.ptt.addEventListener("keydown", (ev) => {
  if ((ev.key === " " || ev.key === "Enter") && !ev.repeat) {
    ev.preventDefault();
    presionar();
  }
});
el.ptt.addEventListener("keyup", (ev) => {
  if (ev.key === " " || ev.key === "Enter") soltar();
});
el.ptt.addEventListener("contextmenu", (ev) => ev.preventDefault());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) soltar();
});
el.escribir.addEventListener("click", () => {
  escribiendo = !escribiendo;
  pintarEscritura();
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
  correoGuardado = valor;
  client?.sendCorreo(valor);
  el.formCorreo.hidden = true;
});
void correoGuardado;
// una imagen que no carga deja a la vista su marcador (RN-04.21); "error" no burbujea, de ahí la captura
document.addEventListener(
  "error",
  (ev) => {
    if (ev.target instanceof HTMLImageElement) ev.target.remove();
  },
  true,
);
pintarVisor();
pintarMicrofono();
