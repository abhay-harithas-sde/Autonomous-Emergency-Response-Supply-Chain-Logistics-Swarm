import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../context/AuthContext';
import { AlertCircle, ArrowRight, Shield, Sparkles } from 'lucide-react';

const AuthSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  fullName: z.string().min(2, 'Enter your commander name').optional(),
});

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  const { loginWithEmail, registerWithEmail, loginDemoCommander, supabaseEnabled } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = AuthSchema.safeParse({
      email,
      password,
      ...(mode === 'register' ? { fullName } : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid form input');
      return;
    }

    setSubmitting(true);
    try {
      const err =
        mode === 'register'
          ? await registerWithEmail(email, password, fullName)
          : await loginWithEmail(email, password);
      if (err) {
        setError(err);
      } else {
        navigate(mode === 'register' ? '/onboarding' : '/dashboard');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = () => {
    loginDemoCommander(fullName.trim() || 'Field Commander');
    navigate('/onboarding');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <Link to="/" className="flex items-center gap-2 mb-6">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center">
          <Shield className="w-5 h-5 text-slate-950 stroke-[2.5]" />
        </div>
        <span className="text-lg font-extrabold tracking-wider text-white">PATHWEAVE</span>
      </Link>

      <div className="w-full max-w-md p-6 rounded-2xl bg-slate-900/85 border border-slate-800 shadow-2xl space-y-5">
        <div>
          <h1 className="text-xl font-bold text-white">
            {mode === 'register' ? 'Register Commander Account' : 'Commander Sign In'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {supabaseEnabled
              ? 'Secured by Supabase Authentication & Row Level Security.'
              : 'Supabase env vars not set — use Demo Commander Access or preview auth.'}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {mode === 'register' && (
            <label className="block">
              <span className="text-slate-300 font-medium">Commander Name</span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Capt. Abhay Harithas"
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
              />
            </label>
          )}

          <label className="block">
            <span className="text-slate-300 font-medium">Email Address</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="commander@agency.org"
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
            />
          </label>

          <label className="block">
            <span className="text-slate-300 font-medium">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting
              ? 'Authenticating...'
              : mode === 'register'
                ? 'Create Account & Continue'
                : 'Sign In to Command Center'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-slate-800" />
          <span className="flex-shrink mx-3 text-[10px] uppercase text-slate-500">or</span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        <button
          type="button"
          onClick={handleDemo}
          className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-cyan-400" />
          Instant Demo Commander Access
        </button>

        <div className="text-center text-xs text-slate-400">
          {mode === 'register' ? (
            <>
              Already registered?{' '}
              <Link to="/login" className="text-cyan-300 hover:underline">
                Sign In
              </Link>
            </>
          ) : (
            <>
              New commander?{' '}
              <Link to="/register" className="text-cyan-300 hover:underline">
                Create an account
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
