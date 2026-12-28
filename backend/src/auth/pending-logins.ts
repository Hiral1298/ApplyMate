/** A sign-in that went to Google and has not come back yet. */
export interface PendingLogin {
  nonce: string;
  verifier: string;
  next: string;
  expiresAt: number;
}

const TTL_MS = 10 * 60 * 1000;
const MAX_PENDING = 200;

/**
 * Kept in memory: one server, and a restart only means "sign in again".
 * Each entry can be used once.
 */
export class PendingLogins {
  private readonly items = new Map<string, PendingLogin>();

  add(state: string, login: Omit<PendingLogin, 'expiresAt'>, nowMs = Date.now()): void {
    this.prune(nowMs);
    if (this.items.size >= MAX_PENDING) this.items.delete(this.items.keys().next().value as string);
    this.items.set(state, { ...login, expiresAt: nowMs + TTL_MS });
  }

  take(state: string, nowMs = Date.now()): PendingLogin | null {
    const login = this.items.get(state);
    this.items.delete(state);
    return login && login.expiresAt > nowMs ? login : null;
  }

  private prune(nowMs: number): void {
    for (const [state, login] of this.items) if (login.expiresAt <= nowMs) this.items.delete(state);
  }
}

/** At most `limit` sign-in steps per address in each window. */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly limit = 20, private readonly windowMs = 10 * 60 * 1000) {}

  allow(key: string, nowMs = Date.now()): boolean {
    if (this.hits.size > 10_000) this.hits.clear();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= nowMs) {
      this.hits.set(key, { count: 1, resetAt: nowMs + this.windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }
}
