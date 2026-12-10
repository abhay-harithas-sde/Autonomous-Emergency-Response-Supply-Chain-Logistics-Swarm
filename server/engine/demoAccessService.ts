import crypto from 'crypto';
import type { CommanderRank, DemoAccessCodeSummary } from '../../shared/types';
import { getSupabaseAdmin, getSupabaseForUser } from '../utils/supabaseAdmin';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const DEMO_TOKEN_PREFIX = 'pw_demo.';
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

interface StoredMemoryCode extends DemoAccessCodeSummary {
  codeHash: string;
}

export interface DemoTokenPayload {
  userId: string;
  sessionId: string;
  email: string;
  fullName: string;
  codeId: string;
  label: string;
  issuedByRank: 'ADMIN' | 'SUPREME_COMMANDER';
  exp: number;
}

export interface RedeemResult {
  valid: boolean;
  reason?: string;
  accessToken?: string;
  expiresAt?: string;
  user?: {
    id: string;
    email: string;
    fullName: string;
    mode: 'DEMO_ACCESS_CODE';
    rankRole: 'DEMO_COMMANDER';
    codeLabel: string;
    issuedByRank: 'ADMIN' | 'SUPREME_COMMANDER';
  };
}

function getSigningSecret(): string {
  return (
    process.env.DEMO_TOKEN_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    EPHEMERAL_FALLBACK_SECRET
  );
}

/** Returns the canonical uppercase SHA-256 hex digest of a secret access code. */
export function hashSecretCode(secretCode: string): string {
  const normalized = secretCode.trim().toUpperCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/** Generates a high-entropy formatted demo access code (PW-XXXX-XXXX-XXXX). */
export function generatePlainSecretCode(): string {
  const group = (len: number) =>
    Array.from({ length: len }, () => CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)]).join(
      ''
    );
  return `PW-${group(4)}-${group(4)}-${group(4)}`;
}

/** Signs an HMAC-SHA256 demo commander session token. */
export function signDemoToken(payload: DemoTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${DEMO_TOKEN_PREFIX}${encoded}.${sig}`;
}

/** Verifies signature timing-safely and checks expiry of a demo commander session token. */
export function verifyDemoToken(token: string): DemoTokenPayload | null {
  if (!token.startsWith(DEMO_TOKEN_PREFIX)) return null;
  const rest = token.slice(DEMO_TOKEN_PREFIX.length);
  const dot = rest.indexOf('.');
  if (dot <= 0) return null;

  const encoded = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as DemoTokenPayload;
    if (!payload?.userId || !payload?.exp || payload.exp <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function getConfiguredAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS?.trim() ?? '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function normalizeRank(raw: unknown): CommanderRank {
  if (
    raw === 'FIELD_OFFICER' ||
    raw === 'SENIOR_COORDINATOR' ||
    raw === 'ADMIN' ||
    raw === 'SUPREME_COMMANDER'
  ) {
    return raw;
  }
  return 'FIELD_OFFICER';
}

/** Manages admin-issued secret demo commander access codes across Supabase and in-memory fallback. */
export class DemoAccessCodeService {
  private memoryCodes: StoredMemoryCode[] = [];

  public async resolveCommanderRank(
    userId: string,
    email: string,
    accessToken?: string
  ): Promise<CommanderRank> {
    let dbRank: CommanderRank = 'FIELD_OFFICER';

    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      try {
        const { data } = await sb
          .from('profiles')
          .select('rank_role')
          .eq('id', userId)
          .maybeSingle();
        if (data && 'rank_role' in data) {
          dbRank = normalizeRank((data as { rank_role?: unknown }).rank_role);
        }
      } catch {
        // ignore transient profile lookup failure and evaluate configured admin fallback
      }
    }

    if (dbRank === 'ADMIN' || dbRank === 'SUPREME_COMMANDER') {
      return dbRank;
    }

    const adminEmails = getConfiguredAdminEmails();
    if (adminEmails.has(email.trim().toLowerCase())) {
      return 'SUPREME_COMMANDER';
    }

    return dbRank;
  }

  public async generateCode(params: {
    adminId: string;
    adminEmail: string;
    adminRank: 'ADMIN' | 'SUPREME_COMMANDER';
    label: string;
    expiresInHours: number;
    maxUses: number;
    accessToken?: string;
  }): Promise<{ secretCode: string; record: DemoAccessCodeSummary }> {
    const secretCode = generatePlainSecretCode();
    const codeHash = hashSecretCode(secretCode);
    const codePrefix = `${secretCode.slice(0, 7)}••••${secretCode.slice(-4)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + params.expiresInHours * 3600_000).toISOString();

    const baseRecord: StoredMemoryCode = {
      id: crypto.randomUUID(),
      codeHash,
      codePrefix,
      label: params.label,
      createdByEmail: params.adminEmail,
      createdByRank: params.adminRank,
      maxUses: params.maxUses,
      usesCount: 0,
      expiresAt,
      revoked: false,
      createdAt: now.toISOString(),
      storage: 'SERVER_MEMORY',
    };

    const sb = getSupabaseForUser(params.accessToken);
    if (sb) {
      const { data, error } = await sb
        .from('demo_access_codes')
        .insert({
          id: baseRecord.id,
          code_hash: codeHash,
          code_prefix: codePrefix,
          label: params.label,
          created_by: params.adminId,
          created_by_email: params.adminEmail,
          created_by_rank: params.adminRank,
          max_uses: params.maxUses,
          expires_at: expiresAt,
        })
        .select('*')
        .single();

      if (!error && data) {
        const mapped: DemoAccessCodeSummary = {
          id: data.id,
          codePrefix: data.code_prefix,
          label: data.label,
          createdByEmail: data.created_by_email,
          createdByRank: data.created_by_rank as 'ADMIN' | 'SUPREME_COMMANDER',
          maxUses: data.max_uses,
          usesCount: data.uses_count,
          expiresAt: data.expires_at,
          revoked: data.revoked,
          createdAt: data.created_at,
          storage: 'SUPABASE_DB',
        };
        return { secretCode, record: mapped };
      }
    }

    this.memoryCodes.unshift(baseRecord);
    const { codeHash: _hidden, ...summary } = baseRecord;
    return { secretCode, record: summary };
  }

  public async listCodes(accessToken?: string): Promise<DemoAccessCodeSummary[]> {
    const dbRows: DemoAccessCodeSummary[] = [];
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data, error } = await sb
        .from('demo_access_codes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && data) {
        for (const row of data) {
          dbRows.push({
            id: row.id,
            codePrefix: row.code_prefix,
            label: row.label,
            createdByEmail: row.created_by_email,
            createdByRank: row.created_by_rank as 'ADMIN' | 'SUPREME_COMMANDER',
            maxUses: row.max_uses,
            usesCount: row.uses_count,
            expiresAt: row.expires_at,
            revoked: row.revoked,
            createdAt: row.created_at,
            storage: 'SUPABASE_DB',
          });
        }
      }
    }

    const memRows = this.memoryCodes.map(({ codeHash: _hidden, ...rest }) => rest);
    const seen = new Set(dbRows.map((r) => r.id));
    return [...dbRows, ...memRows.filter((m) => !seen.has(m.id))];
  }

  public async revokeCode(codeId: string, accessToken?: string): Promise<boolean> {
    let updated = false;
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data, error } = await sb
        .from('demo_access_codes')
        .update({ revoked: true })
        .eq('id', codeId)
        .select('id');
      if (!error && data && data.length > 0) {
        updated = true;
      }
    }

    const mem = this.memoryCodes.find((c) => c.id === codeId);
    if (mem) {
      mem.revoked = true;
      updated = true;
    }
    return updated;
  }

  public async updateCommanderRank(
    targetEmail: string,
    rankRole: CommanderRank,
    accessToken?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const sb = getSupabaseForUser(accessToken);
    if (!sb) {
      return { ok: false, error: 'Supabase database not configured' };
    }

    const { data, error } = await sb.rpc('admin_set_commander_rank', {
      p_target_email: targetEmail,
      p_new_rank: rankRole,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    const payload = data as { ok?: boolean; error?: string } | null;
    if (!payload?.ok) {
      return { ok: false, error: payload?.error ?? 'Failed to update commander rank' };
    }

    return { ok: true };
  }

  public async redeemSecretCode(secretCode: string, fullName: string): Promise<RedeemResult> {
    const codeHash = hashSecretCode(secretCode);
    const nowMs = Date.now();

    // 1. Check in-memory store first (covers fallback & unit test scenarios)
    const mem = this.memoryCodes.find((c) => c.codeHash === codeHash);
    if (mem) {
      if (mem.revoked) return { valid: false, reason: 'This secret auth code has been revoked' };
      if (new Date(mem.expiresAt).getTime() <= nowMs) {
        return { valid: false, reason: 'This secret auth code has expired' };
      }
      if (mem.usesCount >= mem.maxUses) {
        return { valid: false, reason: 'This secret auth code has reached its maximum uses' };
      }
      mem.usesCount += 1;
      return this.issueDemoSession({
        codeId: mem.id,
        label: mem.label,
        issuedByRank: mem.createdByRank,
        fullName,
      });
    }

    // 2. Check Supabase SECURITY DEFINER RPC
    const sb = getSupabaseAdmin();
    if (sb && typeof sb.rpc === 'function') {
      try {
        const { data, error } = await sb.rpc('redeem_demo_access_code', {
          p_code_hash: codeHash,
        });
        if (!error && data) {
          const res = data as {
            valid?: boolean;
            reason?: string;
            id?: string;
            label?: string;
            createdByRank?: 'ADMIN' | 'SUPREME_COMMANDER';
          };
          if (res.valid && res.id) {
            return this.issueDemoSession({
              codeId: res.id,
              label: res.label ?? 'Demo Access Pass',
              issuedByRank: res.createdByRank ?? 'ADMIN',
              fullName,
            });
          }
          return { valid: false, reason: res.reason ?? 'Invalid secret auth code' };
        }
      } catch {
        // ignore transient RPC error
      }
    }

    return { valid: false, reason: 'Invalid secret auth code' };
  }

  private issueDemoSession(params: {
    codeId: string;
    label: string;
    issuedByRank: 'ADMIN' | 'SUPREME_COMMANDER';
    fullName: string;
  }): RedeemResult {
    const sessionMs = 2 * 60 * 60 * 1000; // 2-hour bounded demo pass
    const exp = Date.now() + sessionMs;
    const userId = '00000000-0000-4000-8000-000000000001';
    const sessionId = crypto.randomUUID();
    const email = `demo-${params.codeId.slice(0, 8)}@pathweave.demo`;

    const accessToken = signDemoToken({
      userId,
      sessionId,
      email,
      fullName: params.fullName,
      codeId: params.codeId,
      label: params.label,
      issuedByRank: params.issuedByRank,
      exp,
    });

    return {
      valid: true,
      accessToken,
      expiresAt: new Date(exp).toISOString(),
      user: {
        id: userId,
        email,
        fullName: params.fullName,
        mode: 'DEMO_ACCESS_CODE',
        rankRole: 'DEMO_COMMANDER',
        codeLabel: params.label,
        issuedByRank: params.issuedByRank,
      },
    };
  }
}

export const demoAccessService = new DemoAccessCodeService();
