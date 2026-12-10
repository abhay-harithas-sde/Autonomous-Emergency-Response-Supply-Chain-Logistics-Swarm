import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdmin: SupabaseClient | null = null;

/** Checks whether backend Supabase environment credentials are configured. */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_ANON_KEY?.trim())
  );
}

/** Returns a cached backend Supabase client configured without persistent auth sessions. */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedAdmin) return cachedAdmin;

  const url = process.env.SUPABASE_URL!.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_ANON_KEY!.trim();

  cachedAdmin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cachedAdmin;
}

/** Returns a Supabase client scoped to the service role or caller's RLS-enforced JWT. */
export function getSupabaseForUser(accessToken?: string): SupabaseClient | null {
  if (!isSupabaseConfigured() || !accessToken) return null;
  const url = process.env.SUPABASE_URL!.trim();

  // Prefer service role when explicitly configured on backend, otherwise scope client to user's JWT so RLS works natively
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return getSupabaseAdmin();
  }

  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!anonKey) return null;

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
