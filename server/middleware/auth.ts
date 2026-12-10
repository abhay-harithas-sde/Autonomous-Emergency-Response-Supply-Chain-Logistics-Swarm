import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabaseAdmin';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    accessToken?: string;
    mode: 'SUPABASE_JWT' | 'DEMO_COMMANDER';
  };
}

const DEMO_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'commander@pathweave.local',
  mode: 'DEMO_COMMANDER' as const,
};

export async function attachCommanderUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (isSupabaseConfigured() && token) {
    const sb = getSupabaseAdmin();
    if (sb) {
      try {
        const { data, error } = await sb.auth.getUser(token);
        if (error || !data.user) {
          res.status(401).json({ error: 'Invalid or expired authentication token', code: 'UNAUTHORIZED' });
          return;
        }
        req.user = {
          id: data.user.id,
          email: data.user.email ?? 'commander@supabase.user',
          accessToken: token,
          mode: 'SUPABASE_JWT',
        };
        next();
        return;
      } catch {
        res.status(401).json({ error: 'Token verification failed', code: 'UNAUTHORIZED' });
        return;
      }
    }
  }

  req.user = DEMO_USER;
  next();
}
