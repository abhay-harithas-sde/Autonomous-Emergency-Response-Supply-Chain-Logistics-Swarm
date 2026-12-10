import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

/** Propagates or mints a per-request correlation identifier in X-Request-Id. */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id')?.trim();
  const requestId = incoming && incoming.length <= 128 ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);
  next();
}

/** Sets defensive HTTP security and privacy response headers. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(), camera=()');
  next();
}

/** Terminal Express error handler that redacts internal stack details in production. */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const message = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({
    error: 'Internal operation error',
    code: 'INTERNAL_ERROR',
    detail: process.env.NODE_ENV === 'production' ? undefined : message,
  });
}
