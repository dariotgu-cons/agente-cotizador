// Bloqueo del login por IP tras varios intentos fallidos (RN-07.3, CA-07.1).
export class LoginLimiter {
  private attempts = new Map<string, { count: number; expiresAt: number }>();

  constructor(private now: () => number = Date.now) {}

  /**
   * Cuenta el intento antes de verificar la contraseña, para que las peticiones simultáneas
   * no superen el límite. Devuelve false si la IP está bloqueada.
   */
  tryAcquire(ip: string, maxAttempts: number, blockMs: number): boolean {
    for (const [key, entry] of this.attempts) {
      if (entry.expiresAt <= this.now()) this.attempts.delete(key);
    }
    const entry = this.attempts.get(ip) ?? { count: 0, expiresAt: 0 };
    if (entry.count >= maxAttempts) return false;
    this.attempts.set(ip, { count: entry.count + 1, expiresAt: this.now() + blockMs });
    return true;
  }

  reset(ip: string): void {
    this.attempts.delete(ip);
  }
}
