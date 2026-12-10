import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { SCENARIO_CATALOG } from '@shared/scenarios';
import {
  Activity,
  ArrowRight,
  Bot,
  BrainCircuit,
  CloudSun,
  Globe2,
  Navigation,
  PackageCheck,
  Shield,
  ShieldCheck,
  Truck,
  Zap,
} from 'lucide-react';

export const LandingPage: React.FC = () => {
  const { user, loginDemoCommander } = useAuth();
  const navigate = useNavigate();

  const handleInstantLaunch = () => {
    if (!user) {
      loginDemoCommander('Field Commander');
    }
    navigate('/dashboard');
  };

  const agents = [
    {
      id: 'SENTINEL-WX',
      title: 'Weather & Hazard Sentinel',
      desc: 'Tracks moving cyclone, flood & landslide polygons synced with live Open-Meteo telemetry.',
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
      title: 'Gemini Swarm Commander',
      desc: 'Triages field hospitals, enforces Human-in-the-Loop approvals, and evaluates crisis drills.',
      icon: <BrainCircuit className="w-5 h-5 text-cyan-400" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-md border-b border-slate-800/80 px-5 lg:px-10 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-teal-500 flex items-center justify-center shadow-lg shadow-cyan-500/25">
            <Shield className="w-5 h-5 text-slate-950 stroke-[2.5]" />
          </div>
          <div>
            <div className="text-base font-extrabold tracking-wider text-white">PATHWEAVE</div>
            <div className="text-[10px] text-cyan-300 font-mono">
              AUTONOMOUS EMERGENCY LOGISTICS SWARM
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/drills"
            className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900"
          >
            AI Drills
          </Link>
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
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative max-w-7xl mx-auto px-5 lg:px-10 pt-14 pb-16">
        <div className="absolute -top-24 left-1/4 w-96 h-96 bg-cyan-500/15 blur-3xl rounded-full pointer-events-none" />
        <div className="absolute top-20 right-1/6 w-80 h-80 bg-teal-500/10 blur-3xl rounded-full pointer-events-none" />

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="max-w-3xl space-y-6 relative"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold">
            <Zap className="w-3.5 h-3.5" />
            Multi-Agent AI • Hazard-Aware A* • Supabase RLS • Gemini 2.5 Flash
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.1]">
            Weave Safe Relief Paths{' '}
            <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-sky-400 bg-clip-text text-transparent">
              Through Live Disasters
            </span>
          </h1>

          <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
            When cyclones, earthquakes, and floods sever infrastructure, PathWeave deploys 5
            collaborating AI agents to monitor live Open-Meteo weather, allocate regional cold-chain
            depots, compute A* hazard detours, and autonomously coordinate trucks, amphibious craft,
            and cargo UAVs in real time.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={handleInstantLaunch}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-500 hover:from-cyan-400 hover:to-teal-400 text-slate-950 font-bold text-sm flex items-center gap-2 shadow-xl shadow-cyan-500/25 cursor-pointer transition"
            >
              Launch Live Command Center
              <ArrowRight className="w-4 h-4" />
            </button>
            <Link
              to="/register"
              className="px-5 py-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center gap-2 transition"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Create Commander Account
            </Link>
          </div>
        </motion.div>

        {/* Live KPI Strip Preview */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.15 }}
          className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {[
            { label: 'Specialized AI Agents', value: '5 Autonomous', icon: <Bot className="w-4 h-4 text-cyan-400" /> },
            { label: 'Disaster Theaters', value: '4 Live Regions', icon: <Globe2 className="w-4 h-4 text-emerald-400" /> },
            { label: 'Routing & Weather', value: 'A* + Open-Meteo', icon: <Navigation className="w-4 h-4 text-violet-400" /> },
            { label: 'Security & Persistence', value: 'Supabase RLS + Zod', icon: <Activity className="w-4 h-4 text-amber-400" /> },
          ].map((stat) => (
            <div
              key={stat.label}
              className="p-4 rounded-2xl bg-slate-900/70 backdrop-blur-md border border-slate-800/90 flex items-center gap-3"
            >
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">{stat.icon}</div>
              <div>
                <div className="text-[11px] text-slate-400">{stat.label}</div>
                <div className="text-sm font-bold text-white">{stat.value}</div>
              </div>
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
      <section className="max-w-7xl mx-auto px-5 lg:px-10 py-10 pb-20 space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-white">4 Real-World Disaster Theaters</h2>
          <p className="text-sm text-slate-400">
            Dual-projected across a Tactical A* Schematic Grid and Live Leaflet CARTO/OSM Maps.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {SCENARIO_CATALOG.map((sc) => (
            <div
              key={sc.id}
              className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-3"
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
                onClick={handleInstantLaunch}
                className="w-full py-2 rounded-lg bg-slate-800 hover:bg-cyan-600 text-xs font-semibold text-slate-100 cursor-pointer transition"
              >
                Open in Command Center
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
