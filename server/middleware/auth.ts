import type { NextFunction, Request, Response } from 'express';
import { isAdminRank, type EffectiveAuthRank } from '../../shared/types';
import { demoAccessService, verifyDemoToken } from '../engine/demoAccessService';
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabaseAdmin';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    sessionKey: string;
    email: string;
    fullName?: string;
    accessToken?: string;
    mode: 'SUPABASE_JWT' | 'DEMO_ACCESS_CODE';
    rankRole: EffectiveAuthRank;
  };
}

/** Express middleware verifying Bearer or query token against demo tokens or Supabase JWT. */
export async function attachCommanderUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  // EventSource cannot send custom headers, so SSE /stream also accepts ?token=
  const queryToken =
    req.path === '/stream' && typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const token = headerToken || queryToken;

  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Please sign in or enter an Admin Secret Auth Code.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  // 1. Admin-issued Secret Auth Code Demo Session (HMAC-SHA256 verified)
  if (token.startsWith('pw_demo.')) {
    const payload = verifyDemoToken(token);
    if (!payload) {
      res.status(401).json({
        error: 'Invalid or expired demo commander session token',
        code: 'UNAUTHORIZED',
      });
      return;
    }
    req.user = {
      id: payload.userId,
      sessionKey: `demo:${payload.sessionId || payload.codeId}`,
      email: payload.email,
      fullName: payload.fullName,
      mode: 'DEMO_ACCESS_CODE',
      rankRole: 'DEMO_COMMANDER',
    };
    next();
    return;
  }

  // 2. Standard Supabase JWT Authentication
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error: 'Supabase authentication is not configured on the server.',
      code: 'AUTH_UNAVAILABLE',
    });
    return;
  }

  const sb = getSupabaseAdmin();
  if (!sb) {
    res.status(503).json({
      error: 'Authentication client unavailable.',
      code: 'AUTH_UNAVAILABLE',
    });
    return;
  }

  try {
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({
        error: 'Invalid or expired authentication token',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const email = data.user.email ?? 'commander@supabase.user';
    const rankRole = await demoAccessService.resolveCommanderRank(data.user.id, email, token);
    const fullName =
      typeof data.user.user_metadata?.full_name === 'string'
        ? data.user.user_metadata.full_name
        : undefined;

    req.user = {
      id: data.user.id,
      sessionKey: `user:${data.user.id}`,
      email,
      fullName,
      accessToken: token,
      mode: 'SUPABASE_JWT',
      rankRole,
    };
    next();
  } catch {
    res.status(401).json({
      error: 'Token verification failed',
      code: 'UNAUTHORIZED',
    });
  }
}

/** Middleware restricting access to authenticated Supabase Admin or Supreme Commander ranks. */
export function requireAdminRank(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || req.user.mode !== 'SUPABASE_JWT' || !isAdminRank(req.user.rankRole)) {
    res.status(403).json({
      error: 'Forbidden: Only Admin or Higher-Rank Admin commanders can perform this action.',
      code: 'ADMIN_REQUIRED',
    });
    return;
  }
  next();
}
