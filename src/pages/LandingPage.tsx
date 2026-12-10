import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { GovBanner } from '../components/GovBanner';
import { ThemeToggle } from '../components/ThemeToggle';
import { SCENARIO_CATALOG } from '@shared/scenarios';
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  Building2,
  CloudSun,
  FileCheck2,
  Navigation,
  PackageCheck,
  Satellite,
  Shield,
  ShieldCheck,
  Truck,
} from 'lucide-react';

/** Public entry landing page showcasing active swarm architecture and secure command authentication gates. */
export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const handleCommandCenterLaunch = () => {
    navigate(user ? '/dashboard' : '/login');
  };

  const agents = [
    {
      id: 'SENTINEL-WX',
      title: 'Weather & Hazard Sentinel',
      desc: 'Tracks moving cyclone, flood & landslide polygons synced with live meteorological telemetry.',
      icon: <CloudSun className="w-5 h-5 text-sky-400" />,
    },
    {
      id: 'BROKER-INV',
      title: 'Supplier & Cold-Chain Broker',
      desc: 'Balances regional warehouses, enforces cold-chain rules, and splits multi-depot orders.',
      icon: <PackageCheck className="w-5 h-5 text-emerald-400" />,
    },
    {
      id: 'PATHFINDER-NAV',
      title: 'Hazard-Aware A* Navigator',
      desc: 'Computes safe detours around collapsed bridges and pivots active convoys mid-transit.',
      icon: <Navigation className="w-5 h-5 text-violet-400" />,
    },
    {
      id: 'DISPATCH-FLT',
      title: 'Multi-Modal Fleet Coordinator',
      desc: 'Matches Trucks, Reefers, Amphibious Craft & Cargo UAVs to urgent medical/water needs.',
      icon: <Truck className="w-5 h-5 text-amber-400" />,
    },
    {
      id: 'ORCHESTRATOR-CMD',
      title: 'AI Swarm Commander',
      desc: 'Triages field hospitals, enforces Human-in-the-Loop approvals, and evaluates crisis drills.',
      icon: <BrainCircuit className="w-5 h-5 text-cyan-400" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <GovBanner />

      {/* Top Institutional Navbar */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-5 lg:px-10 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-600 to-teal-600 flex items-center justify-center shadow-sm">
            <Shield className="w-5 h-5 text-white gov-solid-text stroke-[2.2]" />
          </div>
          <div>
            <div className="text-base font-extrabold tracking-wider text-white">PATHWEAVE</div>
            <div className="text-[10px] text-cyan-300 font-mono tracking-wider">
              NATIONAL EMERGENCY RESPONSE &amp; LOGISTICS SWARM
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          {user ? (
            <>
              <Link
                to="/drills"
                className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900"
              >
                AI Drills
              </Link>
              <Link
                to="/dashboard"
                className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20"
              >
                Open Command Center
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1">
      {/* Hero Section */}
      <section className="relative max-w-7xl mx-auto w-full px-5 lg:px-10 pt-12 pb-14 border-b border-slate-800/80">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="max-w-3xl space-y-5 relative"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-mono uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5 text-cyan-400" />
            National Emergency Logistics Command Directorate
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
            Coordinated Relief Routing{' '}
            <span className="gov-hero-gradient bg-clip-text text-transparent">
              Through Active Disasters
            </span>
          </h1>

          <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
            When cyclones, seismic events, and infrastructure failures sever primary corridors,
            PathWeave deploys 5 specialized coordination agents to monitor live meteorological feeds,
            balance regional cold-chain depots, compute hazard-aware detours, and oversee field fleet
            dispatch with full commander oversight.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={handleCommandCenterLaunch}
              className="px-5 py-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white gov-solid-text font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer transition"
            >
              {user ? 'Open Live Command Center' : 'Sign In to Command Center'}
              <ArrowRight className="w-4 h-4" />
            </button>
            {!user && (
              <Link
                to="/register"
                className="px-5 py-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center gap-2 transition"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Register Agency Account
              </Link>
            )}
          </div>
        </motion.div>

        {/* 4 Core Project Feature Boxes */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12 }}
          className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
        >
          {[
            {
              label: 'Multi-Agent Swarm Dispatch',
              value: '5 Autonomous Agents',
              desc: 'Real-time event-bus coordination, cold-chain depot allocation & Human-in-the-Loop control.',
              icon: <Bot className="w-4 h-4 text-cyan-400" />,
            },
            {
              label: 'Satellite & Geo Intelligence',
              value: 'NavIC, Bhuvan & Radar',
              desc: 'Live orbital imagery, precipitation radar overlays, NDMA alerts & Google Maps routing.',
              icon: <Satellite className="w-4 h-4 text-emerald-400" />,
            },
            {
              label: 'Hazard-Aware Pathfinding',
              value: 'Dynamic A* Detours',
              desc: 'Instant corridor rerouting for trucks, reefers, amphibious craft & cargo UAVs.',
              icon: <Navigation className="w-4 h-4 text-violet-400" />,
            },
            {
              label: 'Tactical AI & Preparedness',
              value: 'SITREP, Drills & Replay',
              desc: 'Live executive briefings, 0–10 crisis evaluations, timeline replay & recovery roadmaps.',
              icon: <BrainCircuit className="w-4 h-4 text-amber-400" />,
            },
          ].map((feat) => (
            <div
              key={feat.label}
              className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 border-t-2 border-t-cyan-600 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 shrink-0">
                  {feat.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide truncate">
                    {feat.label}
                  </div>
                  <div className="text-sm font-bold text-white truncate">{feat.value}</div>
                </div>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </motion.div>
      </section>

      {/* 5-Agent Swarm Showcase */}
      <section className="max-w-7xl mx-auto px-5 lg:px-10 py-10 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-white">5-Agent Collaborative Swarm</h2>
            <p className="text-sm text-slate-400">
              Every agent communicates over a live event bus with full Human-in-the-Loop override.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {agents.map((ag, i) => (
            <motion.div
              key={ag.id}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: i * 0.06 }}
              className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 hover:border-cyan-500/40 transition space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">{ag.icon}</div>
                <span className="text-[10px] font-mono text-cyan-300">{ag.id}</span>
              </div>
              <div className="text-sm font-bold text-slate-100">{ag.title}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{ag.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 4 Disaster Theaters */}
      <section className="max-w-7xl mx-auto w-full px-5 lg:px-10 py-10 pb-16 space-y-6 flex-1">
        <div>
          <h2 className="text-2xl font-bold text-white">4 Real-World Disaster Theaters</h2>
          <p className="text-sm text-slate-400">
            Dual-projected across a Tactical A* Schematic Grid and Live Geospatial Maps.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {SCENARIO_CATALOG.map((sc) => (
            <div
              key={sc.id}
              className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <span className="inline-block px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px] font-bold">
                  {sc.severityBadge}
                </span>
                <div className="text-sm font-bold text-white">{sc.name}</div>
                <div className="text-[11px] text-cyan-300 font-mono">{sc.regionLabel}</div>
                <p className="text-xs text-slate-400 leading-relaxed">{sc.description}</p>
              </div>
              <button
                onClick={handleCommandCenterLaunch}
                className="w-full py-2 rounded-lg bg-slate-800 hover:bg-cyan-600 hover:text-white text-xs font-semibold text-slate-100 cursor-pointer transition"
              >
                {user ? 'Open in Command Center' : 'Sign In to Deploy'}
              </button>
            </div>
          ))}
        </div>
      </section>
      </main>

      {/* Official Government Footer */}
      <footer className="border-t border-slate-800 bg-slate-900/70 px-5 lg:px-10 py-5 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-medium text-slate-300">
            <FileCheck2 className="w-4 h-4 text-cyan-400" />
            PathWeave National Emergency Response &amp; Supply Chain Logistics Portal
          </div>
          <div className="font-mono text-[11px] flex items-center gap-4">
            <span>ACCESS: AUTHENTICATED COMMANDERS &amp; ADMIN CODES</span>
            <span>STATUS: OPERATIONAL</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
