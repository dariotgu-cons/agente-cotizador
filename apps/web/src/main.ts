import { VoiceClient, type ServerEvent } from "./ws.js";
import {
  type CotizacionVista,
  type UiState,
  ESTADO_TEXTO,
  RESALTE_MS,
  esCorreoValido,
  lineasCambiadas,
  parseCotizacion,
  parseTarjetas,
} from "./ui/model.js";
import { renderLineas, renderTarjetas, renderTotales } from "./ui/render.js";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const el = {
  orbe: $("orbe"),
  estado: $("estado"),
  aviso: $("aviso"),
  mensaje: $("mensaje"),
  ayudaMic: $("ayuda-mic"),
  hablar: $("btn-hablar"),
  reintentar: $("btn-reintentar"),
  terminar: $("btn-terminar"),
  ver: $("btn-ver") as unknown as HTMLAnchorElement,
  formCorreo: $<HTMLFormElement>("form-correo"),
  correo: $<HTMLInputElement>("correo"),
  correoError: $("correo-error"),
  tarjetas: $("tarjetas"),
  hoja: $("hoja"),
  hojaToggle: $("hoja-toggle"),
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

function setEstado(s: UiState, mensaje?: string): void {
  el.orbe.dataset.estado = s;
  el.estado.textContent = ESTADO_TEXTO[s];
  const activo = s === "conectando" || s === "escuchando" || s === "hablando";
  el.hablar.hidden = s !== "inicio";
  el.aviso.hidden = s !== "inicio";
  el.terminar.hidden = !activo;
  el.reintentar.hidden = s !== "error";
  if (!activo) el.formCorreo.hidden = true;
  el.mensaje.hidden = !mensaje;
  el.mensaje.textContent = mensaje ?? "";
}

function pintarCotizacion(resaltadas: ReadonlySet<string>): void {
  if (!cotizacion) return;
  const t = renderTotales(cotizacion);
  el.total.innerHTML = t.total;
  el.vacia.hidden = cotizacion.lineas.length > 0;
  el.lineas.innerHTML = renderLineas(cotizacion, resaltadas);
  el.desglose.innerHTML = cotizacion.lineas.length ? t.desglose : "";
}

function onEvent(e: ServerEvent): void {
  switch (e.type) {
    case "ready":
      setEstado("escuchando");
      break;
    case "audio":
      setEstado("hablando");
      clearTimeout(hablandoTimer);
      hablandoTimer = setTimeout(() => {
        if (client && !client.player.playing) setEstado("escuchando");
        else if (client) hablandoTimer = setTimeout(() => setEstado("escuchando"), 400);
      }, 600);
      break;
    case "interrupted":
      setEstado("escuchando");
      break;
    case "productos_sugeridos":
      el.tarjetas.innerHTML = renderTarjetas(parseTarjetas(e.productos));
      break;
    case "cotizacion_actualizada": {
      const next = parseCotizacion(e.cotizacion);
      const cambiadas = new Set(lineasCambiadas(cotizacion, next));
      cotizacion = next;
      pintarCotizacion(cambiadas);
      clearTimeout(resalteTimer);
      resalteTimer = setTimeout(() => pintarCotizacion(new Set()), RESALTE_MS);
      break;
    }
    case "pedir_correo":
      el.formCorreo.hidden = false;
      el.correo.focus();
      break;
    case "cotizacion_finalizada":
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
    const denegado = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
    if (denegado) {
      setEstado("inicio", "No pudimos usar tu micrófono.");
      el.ayudaMic.hidden = false; // RN-03.17
    } else {
      setEstado("inicio", err instanceof Error ? err.message : "No se pudo conectar con Paula.");
    }
  }
}

el.hablar.addEventListener("click", () => void iniciar());
el.reintentar.addEventListener("click", () => void iniciar());
el.terminar.addEventListener("click", finalizar);
el.hojaToggle.addEventListener("click", () => {
  const abierta = el.hoja.dataset.abierta !== "true";
  el.hoja.dataset.abierta = String(abierta);
  el.hojaToggle.setAttribute("aria-expanded", String(abierta));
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
