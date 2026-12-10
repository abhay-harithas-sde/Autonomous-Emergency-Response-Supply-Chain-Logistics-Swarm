import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { EffectiveAuthRank } from '@shared/types';
import { isBrowserSupabaseConfigured, supabase } from '../lib/supabaseClient';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  mode: 'SUPABASE' | 'DEMO_CODE';
  rankRole: EffectiveAuthRank;
  codeLabel?: string;
}

export interface RegisterResult {
  error: string | null;
  requiresEmailConfirmation?: boolean;
}

interface StoredDemoCodeSession {
  accessToken: string;
  expiresAt: string;
  user: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  accessToken: string | null;
  supabaseEnabled: boolean;
  loginWithEmail: (email: string, password: string) => Promise<string | null>;
  registerWithEmail: (email: string, password: string, fullName: string) => Promise<RegisterResult>;
  loginWithDemoCode: (secretCode: string, fullName?: string) => Promise<string | null>;
  refreshProfileRank: () => Promise<void>;
  logout: () => Promise<void>;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const DEMO_CODE_SESSION_KEY = 'pathweave_demo_code_session';
const AuthContext = createContext<AuthContextValue | null>(null);

/** Top-level authentication context managing Supabase JWT and admin-issued demo commander sessions. */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const hydrateRankFromProfile = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/v1/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { rankRole?: EffectiveAuthRank; fullName?: string };
      if (data.rankRole) {
        setUser((prev) =>
          prev
            ? {
                ...prev,
                rankRole: data.rankRole!,
                fullName: data.fullName || prev.fullName,
              }
            : prev
        );
      }
    } catch {
      // ignore network error during background rank hydration
    }
  }, []);

  useEffect(() => {
    let active = true;

    const init = async () => {
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        if (data.session?.user) {
          sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
          const token = data.session.access_token;
          setAccessToken(token);
          setUser({
            id: data.session.user.id,
            email: data.session.user.email ?? 'commander@supabase',
            fullName:
              (data.session.user.user_metadata?.full_name as string | undefined) ??
              'Field Commander',
            mode: 'SUPABASE',
            rankRole: 'FIELD_OFFICER',
          });
          setLoading(false);
          void hydrateRankFromProfile(token);
          return;
        }
      }

      const rawDemo = sessionStorage.getItem(DEMO_CODE_SESSION_KEY);
      if (rawDemo) {
        try {
          const parsed = JSON.parse(rawDemo) as StoredDemoCodeSession;
          if (parsed.accessToken && new Date(parsed.expiresAt).getTime() > Date.now()) {
            setAccessToken(parsed.accessToken);
            setUser(parsed.user);
            setLoading(false);
            return;
          }
          sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
        } catch {
          sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
        }
      }

      if (active) {
        setAccessToken(null);
        setUser(null);
        setLoading(false);
      }
    };

    void init();

    if (supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
          const token = session.access_token;
          setAccessToken(token);
          setUser({
            id: session.user.id,
            email: session.user.email ?? 'commander@supabase',
            fullName:
              (session.user.user_metadata?.full_name as string | undefined) ?? 'Field Commander',
            mode: 'SUPABASE',
            rankRole: 'FIELD_OFFICER',
          });
          void hydrateRankFromProfile(token);
        } else if (!sessionStorage.getItem(DEMO_CODE_SESSION_KEY)) {
          setAccessToken(null);
          setUser(null);
        }
      });
      return () => {
        active = false;
        listener.subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, [hydrateRankFromProfile]);

  const refreshProfileRank = useCallback(async () => {
    if (accessToken) {
      await hydrateRankFromProfile(accessToken);
    }
  }, [accessToken, hydrateRankFromProfile]);

  const loginWithEmail = async (email: string, password: string): Promise<string | null> => {
    if (!supabase) {
      return 'Authentication service is currently unavailable on this portal.';
    }
    sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return error.message;
    if (data.session?.user) {
      const token = data.session.access_token;
      setAccessToken(token);
      setUser({
        id: data.session.user.id,
        email: data.session.user.email ?? email,
        fullName:
          (data.session.user.user_metadata?.full_name as string | undefined) ?? 'Field Commander',
        mode: 'SUPABASE',
        rankRole: 'FIELD_OFFICER',
      });
      void hydrateRankFromProfile(token);
    }
    return null;
  };

  const registerWithEmail = async (
    email: string,
    password: string,
    fullName: string
  ): Promise<RegisterResult> => {
    if (!supabase) {
      return {
        error: 'Authentication service is currently unavailable on this portal.',
      };
    }
    sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo:
          typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined,
      },
    });
    if (error) return { error: error.message };

    if (data.session?.user) {
      const token = data.session.access_token;
      setAccessToken(token);
      setUser({
        id: data.session.user.id,
        email: data.session.user.email ?? email,
        fullName: fullName || 'Field Commander',
        mode: 'SUPABASE',
        rankRole: 'FIELD_OFFICER',
      });
      void hydrateRankFromProfile(token);
      return { error: null, requiresEmailConfirmation: false };
    }

    return { error: null, requiresEmailConfirmation: true };
  };

  const loginWithDemoCode = async (
    secretCode: string,
    fullName = 'Demo Commander'
  ): Promise<string | null> => {
    try {
      const res = await fetch('/api/v1/auth/demo-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secretCode: secretCode.trim(),
          fullName: fullName.trim() || 'Demo Commander',
        }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        error?: string;
        accessToken?: string;
        expiresAt?: string;
        user?: {
          id: string;
          email: string;
          fullName: string;
          codeLabel?: string;
        };
      };
      if (!res.ok || !data.accessToken || !data.user || !data.expiresAt) {
        return data.error ?? 'Invalid or expired secret auth code.';
      }

      const authUser: AuthUser = {
        id: data.user.id,
        email: data.user.email,
        fullName: data.user.fullName,
        mode: 'DEMO_CODE',
        rankRole: 'DEMO_COMMANDER',
        codeLabel: data.user.codeLabel,
      };
      const sessionObj: StoredDemoCodeSession = {
        accessToken: data.accessToken,
        expiresAt: data.expiresAt,
        user: authUser,
      };
      sessionStorage.setItem(DEMO_CODE_SESSION_KEY, JSON.stringify(sessionObj));
      setAccessToken(data.accessToken);
      setUser(authUser);
      return null;
    } catch {
      return 'Could not verify secret auth code with server.';
    }
  };

  const logout = async () => {
    sessionStorage.removeItem(DEMO_CODE_SESSION_KEY);
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setAccessToken(null);
  };

  const apiFetch = useCallback(
    (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
      }
      return fetch(input, { ...init, headers });
    },
    [accessToken]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        accessToken,
        supabaseEnabled: isBrowserSupabaseConfigured,
        loginWithEmail,
        registerWithEmail,
        loginWithDemoCode,
        refreshProfileRank,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

/** React hook exposing active commander authentication state, login flows, and authenticated fetch wrapper. */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
