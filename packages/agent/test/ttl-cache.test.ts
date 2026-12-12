import { describe, expect, it } from "vitest";
import { ttlCache } from "../src/ttl-cache.js";

describe("ttlCache", () => {
  it("reutiliza el valor dentro del TTL y recarga al vencer", async () => {
    let t = 0;
    let n = 0;
    const get = ttlCache(1000, async () => ++n, () => t);
    expect(await get()).toBe(1);
    t = 999;
    expect(await get()).toBe(1);
    t = 1000;
    expect(await get()).toBe(2);
  });
  it("no cachea los fallos", async () => {
    let n = 0;
    const get = ttlCache(1000, async () => {
      if (++n === 1) throw new Error("x");
      return n;
    }, () => 0);
    await expect(get()).rejects.toThrow();
    expect(await get()).toBe(2);
  });
});
