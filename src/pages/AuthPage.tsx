import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../context/AuthContext';
import { GovBanner } from '../components/GovBanner';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Shield,
  Sparkles,
} from 'lucide-react';

const AuthSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  fullName: z.string().min(2, 'Enter your commander name').optional(),
});

/** Commander sign-in, registration, and admin-issued secret demo code portal page. */
export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  const { user, loading, loginWithEmail, registerWithEmail, loginWithDemoCode, supabaseEnabled } =
    useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Admin Secret Auth Code for Instant Demo Commander Access
  const [demoOpen, setDemoOpen] = useState(false);
  const [secretCode, setSecretCode] = useState('');
  const [showSecretCode, setShowSecretCode] = useState(false);
  const [demoName, setDemoName] = useState('');
  const [submittingDemo, setSubmittingDemo] = useState(false);

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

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
      if (mode === 'register') {
        const res = await registerWithEmail(email, password, fullName);
        if (res.error) {
          setError(res.error);
        } else if (res.requiresEmailConfirmation) {
          setNotice(
            'Account created! Please check your email inbox to confirm your address, then sign in.'
          );
        } else {
          navigate('/onboarding');
        }
      } else {
        const err = await loginWithEmail(email, password);
        if (err) {
          setError(err);
        } else {
          navigate('/dashboard');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (secretCode.trim().length < 6) {
      setError('Enter the Secret Auth Code issued by an Admin or Higher-Rank Admin.');
      return;
    }

    setSubmittingDemo(true);
    try {
      const err = await loginWithDemoCode(
        secretCode,
        demoName.trim() || fullName.trim() || 'Demo Commander'
      );
      if (err) {
        setError(err);
      } else {
        navigate('/onboarding');
      }
    } finally {
      setSubmittingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to sign in form
      </a>
      <GovBanner />
      <header className="px-5 lg:px-10 py-3 border-b border-slate-800/80 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-600 to-teal-600 flex items-center justify-center">
            <Shield className="w-4 h-4 text-white gov-solid-text stroke-[2.2]" />
          </div>
          <span className="text-base font-extrabold tracking-wider text-white">PATHWEAVE</span>
        </Link>
        <ThemeToggle />
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md p-6 rounded-xl bg-slate-900/90 border border-slate-800 border-t-4 border-t-cyan-600 shadow-lg space-y-5">
        <div>
          <h1 className="text-xl font-bold text-white">
            {mode === 'register' ? 'Register Commander Account' : 'Commander Sign In'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {supabaseEnabled
              ? 'Secured by Role-Based Authentication & Access Governance. Sign in or enter an Admin Secret Auth Code.'
              : 'Sign in requires portal authentication or a valid Admin Secret Auth Code.'}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {notice && (
          <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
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
            disabled={submitting || !supabaseEnabled}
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

        {!demoOpen ? (
          <button
            type="button"
            onClick={() => setDemoOpen(true)}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-cyan-400" />
            Instant Demo Commander Access
          </button>
        ) : (
          <form
            onSubmit={handleDemoCodeSubmit}
            className="p-3.5 rounded-xl bg-slate-950/90 border border-cyan-500/35 space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                Instant Demo Commander Access
              </span>
              <button
                type="button"
                onClick={() => setDemoOpen(false)}
                className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Enter a Secret Auth Code generated by an <strong className="text-slate-200">Admin</strong> or{' '}
              <strong className="text-slate-200">Higher-Rank Admin</strong>.
            </p>
            <label className="block">
              <span className="text-slate-300 font-medium">Demo Commander Name</span>
              <input
                type="text"
                value={demoName}
                onChange={(e) => setDemoName(e.target.value)}
                placeholder="Capt. Field Evaluator"
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
              />
            </label>
            <label className="block">
              <span className="text-slate-300 font-medium">Admin Secret Auth Code</span>
              <div className="relative mt-1">
                <input
                  type={showSecretCode ? 'text' : 'password'}
                  required
                  value={secretCode}
                  onChange={(e) => setSecretCode(e.target.value)}
                  placeholder="PW-XXXX-XXXX-XXXX"
                  className="w-full bg-slate-900 border border-cyan-500/40 rounded-lg px-3 py-1.5 pr-9 text-slate-100 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSecretCode((v) => !v)}
                  aria-label={showSecretCode ? 'Hide secret code' : 'Show secret code'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showSecretCode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </label>
            <button
              type="submit"
              disabled={submittingDemo}
              className="w-full py-2 rounded-lg bg-gradient-to-r from-cyan-700 to-teal-700 hover:from-cyan-600 hover:to-teal-600 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {submittingDemo ? 'Verifying Secret Code...' : 'Verify Code & Launch Demo'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        <div className="text-center text-xs text-slate-400">
          {mode === 'register' ? (
            <>
              Already registered?{' '}
              <Link to="/login" className="text-cyan-300 underline font-medium hover:text-cyan-200">
                Sign In
              </Link>
            </>
          ) : (
            <>
              New commander?{' '}
              <Link to="/register" className="text-cyan-300 underline font-medium hover:text-cyan-200">
                Create an account
              </Link>
            </>
          )}
        </div>
        </div>
      </main>
    </div>
  );
};
