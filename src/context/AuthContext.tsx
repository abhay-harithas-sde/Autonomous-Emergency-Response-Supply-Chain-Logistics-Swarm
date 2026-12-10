import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isBrowserSupabaseConfigured, supabase } from '../lib/supabaseClient';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  mode: 'SUPABASE' | 'DEMO';
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  accessToken: string | null;
  supabaseEnabled: boolean;
  loginWithEmail: (email: string, password: string) => Promise<string | null>;
  registerWithEmail: (email: string, password: string, fullName: string) => Promise<string | null>;
  loginDemoCommander: (name?: string) => void;
  logout: () => Promise<void>;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const DEMO_STORAGE_KEY = 'pathweave_demo_user';
const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const init = async () => {
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        if (data.session?.user) {
          setAccessToken(data.session.access_token);
          setUser({
            id: data.session.user.id,
            email: data.session.user.email ?? 'commander@supabase',
            fullName:
              (data.session.user.user_metadata?.full_name as string | undefined) ??
              'Field Commander',
            mode: 'SUPABASE',
          });
          setLoading(false);
          return;
        }
      }

      const savedDemo = localStorage.getItem(DEMO_STORAGE_KEY);
      if (savedDemo) {
        try {
          setUser(JSON.parse(savedDemo) as AuthUser);
        } catch {
          localStorage.removeItem(DEMO_STORAGE_KEY);
        }
      }
      setLoading(false);
    };

    void init();

    if (supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          setAccessToken(session.access_token);
          setUser({
            id: session.user.id,
            email: session.user.email ?? 'commander@supabase',
            fullName:
              (session.user.user_metadata?.full_name as string | undefined) ?? 'Field Commander',
            mode: 'SUPABASE',
          });
        } else {
          setAccessToken(null);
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
  }, []);

  const loginWithEmail = async (email: string, password: string): Promise<string | null> => {
    if (!supabase) {
      loginDemoCommander(email.split('@')[0]);
      return null;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  };

  const registerWithEmail = async (
    email: string,
    password: string,
    fullName: string
  ): Promise<string | null> => {
    if (!supabase) {
      loginDemoCommander(fullName);
      return null;
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    return error ? error.message : null;
  };

  const loginDemoCommander = (name = 'Field Commander') => {
    const demo: AuthUser = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'commander@pathweave.local',
      fullName: name,
      mode: 'DEMO',
    };
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demo));
    setUser(demo);
  };

  const logout = async () => {
    localStorage.removeItem(DEMO_STORAGE_KEY);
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
        loginDemoCommander,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
