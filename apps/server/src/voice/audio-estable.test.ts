import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createAudioDump } from "./audio-dump.js";
import { buildLiveConfig } from "./gemini-live.js";
import { clientMessageSchema } from "./protocol.js";

describe("voz de Paula (RN-03.1)", () => {
  it("pide a Gemini la voz configurada en voz_paula", () => {
    const cfg = buildLiveConfig("p", null, [], "Kore");
    expect(cfg.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName).toBe("Kore");
  });
});

describe("diagnóstico de audio (RN-03.8)", () => {
  it("guarda el PCM de salida de la sesión como WAV mono 24 kHz", async () => {
    const dir = mkdtempSync(join(tmpdir(), "paula-"));
    const dump = createAudioDump(dir)("abc");
    dump.add(Buffer.from([1, 0, 2, 0]).toString("base64"));
    dump.add(Buffer.from([3, 0]).toString("base64"));
    await dump.close();
    const [file] = readdirSync(dir);
    const wav = readFileSync(join(dir, file!));
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(6);
    expect([...wav.subarray(44)]).toEqual([1, 0, 2, 0, 3, 0]);
    rmSync(dir, { recursive: true });
  });

  it("valida las estadísticas del reproductor que manda el navegador", () => {
    const ok = { type: "audio_stats", sample_rate: 48000, estado: "running", cortes: 1 };
    expect(clientMessageSchema.safeParse(ok).success).toBe(true);
    expect(clientMessageSchema.parse({ ...ok, variante: "loopback+compuerta" })).toMatchObject({
      variante: "loopback+compuerta",
    });
    expect(clientMessageSchema.safeParse({ ...ok, estado: "x".repeat(100) }).success).toBe(false);
  });
});
