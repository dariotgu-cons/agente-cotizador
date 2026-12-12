// Diagnóstico (RN-03.8): guarda el audio que entrega Gemini, tal cual llega, para escucharlo aparte.
// Apagado por defecto; se activa con VOICE_DUMP_DIR. Los .wav quedan fuera de git.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface AudioDump {
  add(base64Pcm24k: string): void;
  close(): Promise<void>;
}

const RATE = 24_000;

function wavHeader(bytes: number): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + bytes, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(bytes, 40);
  return h;
}

export function createAudioDump(dir: string): (sessionId: string) => AudioDump {
  return (sessionId) => {
    const chunks: Buffer[] = [];
    return {
      add: (b64) => void chunks.push(Buffer.from(b64, "base64")),
      async close() {
        if (!chunks.length) return;
        const pcm = Buffer.concat(chunks.splice(0));
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, `paula-${Date.now()}-${sessionId}.wav`), Buffer.concat([wavHeader(pcm.length), pcm]));
      },
    };
  };
}
