import { describe, expect, it } from "vitest";
import { createSupabaseStorage } from "./storage.js";

function setup(respuestas: Response[]) {
  const llamadas: { url: string; method?: string; headers: Record<string, string>; body: unknown }[] = [];
  const storage = createSupabaseStorage({ url: "https://x.supabase.co/", serviceKey: "llave" }, async (url, init) => {
    llamadas.push({ url: String(url), method: init?.method, headers: init?.headers as Record<string, string>, body: init?.body });
    return respuestas.shift()!;
  });
  return { storage, llamadas };
}
const ok = () => new Response("{}", { status: 200 });
const error = (statusCode: string, message: string) => new Response(JSON.stringify({ statusCode, message }), { status: 400 });

describe("Supabase Storage (RN-07.17, RN-01.12)", () => {
  it("sube al bucket productos reemplazando y devuelve la URL pública", async () => {
    const { storage, llamadas } = setup([ok()]);
    const url = await storage.subir("CEM-001.webp", Buffer.from("x"));
    expect(url).toBe("https://x.supabase.co/storage/v1/object/public/productos/CEM-001.webp");
    expect(llamadas[0]).toMatchObject({ url: "https://x.supabase.co/storage/v1/object/productos/CEM-001.webp", method: "POST" });
    expect(llamadas[0]!.headers).toMatchObject({ authorization: "Bearer llave", "content-type": "image/webp", "x-upsert": "true" });
  });

  it("si el bucket no existe lo crea como público y reintenta", async () => {
    const { storage, llamadas } = setup([error("404", "Bucket not found"), ok(), ok()]);
    await storage.subir("CEM-001.webp", Buffer.from("x"));
    expect(llamadas.map((l) => l.url.split("/storage/v1/")[1])).toEqual(["object/productos/CEM-001.webp", "bucket", "object/productos/CEM-001.webp"]);
    expect(JSON.parse(String(llamadas[1]!.body))).toEqual({ id: "productos", name: "productos", public: true });
  });

  it("borrar un archivo que no existe no es error; otros fallos sí", async () => {
    await expect(setup([error("404", "Object not found")]).storage.borrar("A.webp")).resolves.toBeUndefined();
    await expect(setup([error("403", "denied")]).storage.borrar("A.webp")).rejects.toThrow();
    await expect(setup([error("403", "denied")]).storage.subir("A.webp", Buffer.from("x"))).rejects.toThrow();
  });
});
