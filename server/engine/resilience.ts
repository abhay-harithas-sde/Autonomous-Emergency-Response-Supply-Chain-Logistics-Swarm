export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ServiceResilienceStatus {
  name: string;
  state: CircuitState;
  failureCount: number;
  successCount: number;
  lastError?: string;
  lastLatencyMs?: number;
  lastUpdatedAt: string;
  cooldownUntil?: number;
}

/** Finite-state circuit breaker with exponential backoff retries for external API integrations. */
export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private successCount = 0;
  private lastError: string | undefined;
  private lastLatencyMs: number | undefined;
  private lastUpdatedAt = new Date().toISOString();
  private cooldownUntil = 0;

  constructor(
    public readonly name: string,
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 30_000
  ) {}

  public getStatus(): ServiceResilienceStatus {
    if (this.state === 'OPEN' && Date.now() >= this.cooldownUntil) {
      this.state = 'HALF_OPEN';
    }
    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastError: this.lastError,
      lastLatencyMs: this.lastLatencyMs,
      lastUpdatedAt: this.lastUpdatedAt,
      cooldownUntil: this.state === 'OPEN' ? this.cooldownUntil : undefined,
    };
  }

  public async execute<T>(
    operation: () => Promise<T>,
    options: { retries?: number; baseDelayMs?: number } = {}
  ): Promise<T> {
    const retries = options.retries ?? 2;
    const baseDelayMs = options.baseDelayMs ?? 250;

    if (this.state === 'OPEN') {
      if (Date.now() < this.cooldownUntil) {
        throw new Error(`CircuitBreaker[${this.name}] is OPEN`);
      }
      this.state = 'HALF_OPEN';
    }

    let attempt = 0;
    let lastErr: unknown;

    while (attempt <= retries) {
      const t0 = Date.now();
      try {
        const result = await operation();
        this.lastLatencyMs = Date.now() - t0;
        this.successCount += 1;
        this.failureCount = 0;
        this.state = 'CLOSED';
        this.lastError = undefined;
        this.lastUpdatedAt = new Date().toISOString();
        return result;
      } catch (err) {
        lastErr = err;
        this.lastLatencyMs = Date.now() - t0;
        attempt += 1;
        if (attempt <= retries) {
          const jitter = Math.floor(Math.random() * 60);
          const delay = baseDelayMs * Math.pow(2, attempt - 1) + jitter;
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }

    this.failureCount += 1;
    this.lastError = lastErr instanceof Error ? lastErr.message : String(lastErr);
    this.lastUpdatedAt = new Date().toISOString();
    if (this.failureCount >= this.failureThreshold || this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.cooldownUntil = Date.now() + this.cooldownMs;
    }

    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }
}

export const openMeteoBreaker = new CircuitBreaker('open-meteo-api', 3, 25_000);
export const geminiBreaker = new CircuitBreaker('gemini-2.5-flash', 3, 30_000);
export const osrmBreaker = new CircuitBreaker('osrm-routing-api', 3, 25_000);
export const satelliteBreaker = new CircuitBreaker('satellite-telemetry-api', 3, 25_000);
export const indiaGovBreaker = new CircuitBreaker('india-gov-sachet', 3, 25_000);
export const googleRoutesBreaker = new CircuitBreaker('google-routes-api', 3, 25_000);
