import { randomBytes } from "node:crypto";

export interface SessionLimits {
  sesiones_por_ip_hora: number;
  sesiones_simultaneas: number;
}
export const DEFAULT_LIMITS: SessionLimits = { sesiones_por_ip_hora: 5, sesiones_simultaneas: 3 };

const HOUR_MS = 3_600_000;
const TOKEN_TTL_MS = 60_000;

interface Entry {
  ip: string;
  expiresAt: number;
  connected: boolean;
}

export class SessionStore {
  private tokens = new Map<string, Entry>();
  private byIp = new Map<string, number[]>();

  constructor(
    private getLimits: () => SessionLimits | Promise<SessionLimits> = () => DEFAULT_LIMITS,
    private now: () => number = Date.now,
  ) {}

  private sweep(): void {
    const t = this.now();
    for (const [k, e] of this.tokens) if (!e.connected && e.expiresAt <= t) this.tokens.delete(k);
  }

  /** RN-03.13: devuelve token, o null si se excede algún límite. */
  async create(ip: string): Promise<string | null> {
    this.sweep();
    const limits = await this.getLimits();
    const t = this.now();
    const recent = (this.byIp.get(ip) ?? []).filter((x) => t - x < HOUR_MS);
    if (recent.length >= limits.sesiones_por_ip_hora) return null;
    if (this.tokens.size >= limits.sesiones_simultaneas) return null;
    recent.push(t);
    this.byIp.set(ip, recent);
    const token = randomBytes(12).toString("base64url");
    this.tokens.set(token, { ip, expiresAt: t + TOKEN_TTL_MS, connected: false });
    return token;
  }

  /** Valida y marca el token como en uso (un solo uso). */
  claim(token: string | undefined): boolean {
    if (!token) return false;
    const e = this.tokens.get(token);
    if (!e || e.connected || e.expiresAt <= this.now()) return false;
    e.connected = true;
    return true;
  }

  release(token: string): void {
    this.tokens.delete(token);
  }
}
