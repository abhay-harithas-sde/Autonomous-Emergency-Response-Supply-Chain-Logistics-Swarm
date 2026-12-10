import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { GovBanner } from './GovBanner';
import { NetworkBadge } from './NetworkBadge';
import { ThemeToggle } from './ThemeToggle';
import {
  Activity,
  Bookmark,
  BrainCircuit,
  LogOut,
  Shield,
  User,
} from 'lucide-react';

/** Shared top navigation bar for portal routes, rank indicator, theme switcher, and logout. */
export const PortalNav: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navLinks = [
    { to: '/dashboard', label: 'Command Center', icon: <Activity className="w-3.5 h-3.5" /> },
    { to: '/drills', label: 'AI Drills & Plans', icon: <BrainCircuit className="w-3.5 h-3.5" /> },
    { to: '/history', label: 'Saved & History', icon: <Bookmark className="w-3.5 h-3.5" /> },
    { to: '/profile', label: 'Profile', icon: <User className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="sticky top-0 z-40">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <GovBanner />
      <header className="bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
      <Link to="/" className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center shadow-lg shadow-cyan-500/20">
          <Shield className="w-4 h-4 text-slate-950 stroke-[2.5]" />
        </div>
        <div>
          <span className="text-sm font-bold tracking-wider text-slate-100">PATHWEAVE</span>
          <span className="hidden sm:inline text-[10px] text-cyan-300 ml-2 font-mono">
            DISASTER LOGISTICS SWARM
          </span>
        </div>
      </Link>

      <nav aria-label="Primary portal navigation" className="flex flex-wrap items-center gap-1.5">
        {navLinks.map((lnk) => {
          const active = location.pathname === lnk.to;
          return (
            <Link
              key={lnk.to}
              to={lnk.to}
              aria-current={active ? 'page' : undefined}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                active
                  ? 'bg-cyan-500/20 border border-cyan-500/40 text-cyan-200'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              }`}
            >
              {lnk.icon}
              {lnk.label}
            </Link>
          );
        })}

        <NetworkBadge />
        <ThemeToggle />
        {user ? (
          <div className="flex items-center gap-2 ml-1">
            <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-mono text-cyan-300">
              {user.rankRole}
            </span>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 ml-2">
            <Link
              to="/login"
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white"
            >
              Get Started
            </Link>
          </div>
        )}
      </nav>
      </header>
    </div>
  );
};
