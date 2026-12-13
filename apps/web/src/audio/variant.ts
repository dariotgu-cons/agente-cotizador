/**
 * Variantes de audio para comparar en el celular con `?audio=...` (RN-03.8). En iPhone el volumen de Paula
 * se hunde cuando el micrófono capta ruido; estas son formas distintas de evitarlo. Se combinan con `+`.
 * Sin parámetro (o con un valor desconocido) sale por loopback; `?audio=actual` vuelve a la salida directa.
 * Si el loopback no está disponible, output.ts cae a la directa.
 */
export interface AudioVariant {
  /** navigator.audioSession.type = "play-and-record" (Safari/WebKit). */
  sesion: boolean;
  /** Por dónde sale Paula: directo del AudioContext, por un <audio> o por un loopback WebRTC local. */
  salida: "directa" | "elemento" | "loopback";
  /** Sin cancelación de eco/AGC/supresión del navegador; compuerta por software (gate.ts). */
  compuerta: boolean;
  nombre: string;
}

export function parseAudioVariant(search: string): AudioVariant {
  // en la query "+" llega como espacio
  const pedidas = new Set((new URLSearchParams(search).get("audio") ?? "").toLowerCase().split(/[\s,+]+/));
  const sesion = pedidas.has("sesion");
  const compuerta = pedidas.has("compuerta");
  // "sesion" y "compuerta" solas se siguen comparando sobre la salida directa
  const porDefecto = !["actual", "sesion", "compuerta"].some((v) => pedidas.has(v));
  const salida = pedidas.has("loopback")
    ? "loopback"
    : pedidas.has("elemento")
      ? "elemento"
      : porDefecto
        ? "loopback"
        : "directa";
  const partes = [sesion && "sesion", salida !== "directa" && salida, compuerta && "compuerta"].filter(Boolean);
  return { sesion, salida, compuerta, nombre: partes.join("+") || "actual" };
}

/** Pide a WebKit la categoría de grabar y reproducir. Devuelve false si el navegador no la tiene. */
export function setAudioSession(type: "play-and-record" | "auto"): boolean {
  const session = (globalThis.navigator as { audioSession?: { type: string } } | undefined)?.audioSession;
  if (!session) return false;
  try {
    session.type = type;
    return true;
  } catch {
    return false;
  }
}

/** Etiqueta discreta con la variante activa; solo cuando la URL trae `?audio=`. */
export function showVariantLabel(text: string): void {
  if (typeof document === "undefined" || !new URLSearchParams(globalThis.location?.search ?? "").has("audio")) return;
  let label = document.getElementById("audio-variante");
  if (!label) {
    label = document.createElement("div");
    label.id = "audio-variante";
    label.style.cssText =
      "position:fixed;top:2px;right:4px;z-index:9;font:11px/1.2 system-ui,sans-serif;opacity:.55;pointer-events:none";
    document.body.append(label);
  }
  label.textContent = `audio: ${text}`;
}
