// Sesiones del operador en memoria con cookie firmada (RN-07.2). Un reinicio del servidor cierra las sesiones.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "paula_admin";
const COOKIE_ATTRS = "Path=/api/admin; HttpOnly; Secure; SameSite=Strict";

export const sessionCookie = (value: string, maxAgeSeconds: number) =>
  `${SESSION_COOKIE}=${value}; Max-Age=${maxAgeSeconds}; ${COOKIE_ATTRS}`;
export const clearedSessionCookie = () => sessionCookie("", 0);

export class AdminSessions {
  private expirations = new Map<string, number>();

  constructor(
    private secret: string,
    private now: () => number = Date.now,
  ) {}

  /** Devuelve el valor firmado para la cookie. */
  create(ttlMs: number): string {
    for (const [id, expiresAt] of this.expirations) {
      if (expiresAt <= this.now()) this.expirations.delete(id);
    }
    const id = randomBytes(32).toString("base64url");
    this.expirations.set(id, this.now() + ttlMs);
    return `${id}.${this.sign(id)}`;
  }

  isValid(cookieHeader: string | undefined): boolean {
    const id = this.idFrom(cookieHeader);
    return id !== null && (this.expirations.get(id) ?? 0) > this.now();
  }

  destroy(cookieHeader: string | undefined): void {
    const id = this.idFrom(cookieHeader);
    if (id !== null) this.expirations.delete(id);
  }

  private sign(id: string): string {
    return createHmac("sha256", this.secret).update(id).digest("base64url");
  }

  /** Id de la cookie de sesión, solo si la firma es válida. */
  private idFrom(cookieHeader: string | undefined): string | null {
    const prefix = `${SESSION_COOKIE}=`;
    const value = cookieHeader?.split(";").map((c) => c.trim()).find((c) => c.startsWith(prefix))?.slice(prefix.length);
    const [id, signature] = value?.split(".") ?? [];
    if (!id || !signature) return null;
    const expected = Buffer.from(this.sign(id));
    const received = Buffer.from(signature);
    return expected.length === received.length && timingSafeEqual(expected, received) ? id : null;
  }
}
