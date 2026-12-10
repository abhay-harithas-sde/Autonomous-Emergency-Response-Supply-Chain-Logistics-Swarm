import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isBrowserSupabaseConfigured = Boolean(url?.trim() && anonKey?.trim());

export const supabase: SupabaseClient | null = isBrowserSupabaseConfigured
  ? createClient(url!.trim(), anonKey!.trim())
  : null;
