import type { NextFunction, Request, Response } from 'express';

export interface TelemetryMetricsSnapshot {
  totalRequests: number;
  errorResponses: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  lastUpdatedAt: string;
}

const latencyWindow: number[] = [];
const MAX_SAMPLES = 200;
let totalRequests = 0;
let errorResponses = 0;

/**
 * Structured JSON observability middleware capturing latency, status codes,
 * and correlation request IDs without emitting credentials or raw tokens.
 */
export function structuredObservabilityMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const t0 = Date.now();
  res.on('finish', () => {
    const durationMs = Math.max(0, Date.now() - t0);
    totalRequests += 1;
    if (res.statusCode >= 500) {
      errorResponses += 1;
    }
    latencyWindow.push(durationMs);
    if (latencyWindow.length > MAX_SAMPLES) {
      latencyWindow.shift();
    }

    if (process.env.VITEST !== 'true' && process.env.LOG_STRUCTURED !== 'false' && req.path !== '/health/live') {
      const requestId = res.getHeader('X-Request-Id');
      const record = {
        ts: new Date().toISOString(),
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        requestId: typeof requestId === 'string' ? requestId : undefined,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs,
      };
      console.log(JSON.stringify(record));
    }
  });
  next();
}

/** Returns rolling API latency and error telemetry for SRE inspection. */
export function getTelemetryMetricsSnapshot(): TelemetryMetricsSnapshot {
  const sorted = [...latencyWindow].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, n) => acc + n, 0);
  const avg = sorted.length > 0 ? Number((sum / sorted.length).toFixed(1)) : 0;
  const p95Idx = sorted.length > 0 ? Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95)) : 0;
  const p95 = sorted.length > 0 ? sorted[p95Idx] : 0;

  return {
    totalRequests,
    errorResponses,
    avgLatencyMs: avg,
    p95LatencyMs: p95,
    lastUpdatedAt: new Date().toISOString(),
  };
}
