import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import {
  AutonomyMode,
  PriorityLevel,
  ReplayFrame,
  ScenarioId,
  SimulationState,
  SupplyType,
} from '@shared/types';
import { SCENARIO_CATALOG } from '@shared/scenarios';
import { TacticalMap } from './components/TacticalMap';
import { GovBanner } from './components/GovBanner';
import { ThemeToggle } from './components/ThemeToggle';
import { LeafletGeoMap } from './components/LeafletGeoMap';
import { SwarmCommsPanel } from './components/SwarmCommsPanel';
import { OperationsDrawer } from './components/OperationsDrawer';
import { ApiExplorerPanel } from './components/ApiExplorerPanel';
import { SwarmIntelLab } from './components/SwarmIntelLab';
import { ReplayBar } from './components/ReplayBar';
import { ToastItem, ToastStack } from './components/ToastStack';
import {
  SwarmBottomCarousels,
  TheaterCarouselModal,
} from './components/SwarmCarousels';
import { playTacticalTone } from './utils/audioAlerts';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Bot,
  BrainCircuit,
  CheckCircle2,
  CloudSun,
  Cpu,
  Flame,
  Globe2,
  History,
  Keyboard,
  Map as MapIcon,
  Network,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Route,
  Satellite,
  Save,
  Server,
  Shield,
  StepForward,
  Truck,
  User,
  Users,
  Volume2,
  VolumeX,
  Warehouse,
} from 'lucide-react';

type RightTab = 'COMMS' | 'INTEL' | 'ORDERS' | 'SUPPLIERS' | 'CHAOS' | 'SITREP' | 'API';
type MapViewMode = 'TACTICAL' | 'GEO_LEAFLET';

export function App() {
  const { apiFetch, accessToken } = useAuth();
  const [state, setState] = useState<SimulationState | null>(null);
  const [connected, setConnected] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('COMMS');
  const [mapMode, setMapMode] = useState<MapViewMode>('TACTICAL');
  const [focusedVehicleId, setFocusedVehicleId] = useState<string | null>(null);
  const [showTheaterModal, setShowTheaterModal] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayFrame, setReplayFrame] = useState<ReplayFrame | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const lastMsgIdRef = useRef<string | null>(null);
  const audioRef = useRef(false);
  audioRef.current = audioEnabled;

  const pushToast = useCallback((kind: ToastItem['kind'], title: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let es: EventSource | null = null;
    let pollTimer: number | null = null;

    const connectSSE = () => {
      es = new EventSource(`/api/v1/stream?token=${encodeURIComponent(accessToken)}`);
      es.onopen = () => setConnected(true);
      es.onmessage = (ev) => {
        try {
          const next = JSON.parse(ev.data) as SimulationState;
          const topMsg = next.messages[0];
          if (topMsg && topMsg.id !== lastMsgIdRef.current) {
            lastMsgIdRef.current = topMsg.id;
            if (audioRef.current) {
              if (topMsg.severity === 'critical') playTacticalTone('CRITICAL');
              else if (topMsg.type === 'REROUTE_EXEC') playTacticalTone('REROUTE');
              else if (topMsg.severity === 'success') playTacticalTone('DELIVERED');
            }
          }
          setState(next);
          setConnected(true);
        } catch {
          // ignore malformed heartbeat
        }
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        if (!pollTimer) {
          pollTimer = window.setInterval(async () => {
            try {
              const r = await apiFetch('/api/v1/state');
              if (r.ok) {
                setState((await r.json()) as SimulationState);
                setConnected(true);
              }
            } catch {
              setConnected(false);
            }
          }, 2000);
        }
      };
    };

    apiFetch('/api/v1/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setState(data as SimulationState);
      })
      .catch(() => undefined);

    connectSSE();

    return () => {
      es?.close();
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [apiFetch, accessToken]);

  const postJson = useCallback(
    async (url: string, body: unknown, toastMsg?: { kind: ToastItem['kind']; title: string }) => {
      const res = await apiFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const next = (await res.json()) as SimulationState;
        setState(next);
        if (toastMsg) pushToast(toastMsg.kind, toastMsg.title);
      }
    },
    [apiFetch, pushToast]
  );

  const syncLiveWeather = useCallback(async () => {
    await postJson(
      '/api/v1/satellite/sync',
      {},
      { kind: 'info', title: 'Synced Live Satellite & Atmospheric Telemetry' }
    );
  }, [postJson]);

  const handleSaveSnapshot = useCallback(async () => {
    if (!state) return;
    const res = await apiFetch('/api/v1/missions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `${state.scenarioName} (${state.simTimeLabel})`,
      }),
    });
    if (res.ok) {
      setSavedToast(true);
      pushToast('success', 'Mission snapshot saved to History');
      setTimeout(() => setSavedToast(false), 2000);
    }
  }, [apiFetch, state, pushToast]);

  // Commander Keyboard Shortcuts (Space=Pause/Resume, S=Step, M=Toggle Map, K=Help)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space' && state) {
        e.preventDefault();
        void postJson('/api/v1/control', { running: !state.running });
      } else if (e.key.toLowerCase() === 's') {
        void postJson('/api/v1/control', { stepTicks: 1 });
      } else if (e.key.toLowerCase() === 'm') {
        setMapMode((m) => (m === 'TACTICAL' ? 'GEO_LEAFLET' : 'TACTICAL'));
      } else if (e.key.toLowerCase() === 'k' || e.key === '?') {
        setShowShortcuts((s) => !s);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state, postJson]);

  const mapDisplayState = useMemo(() => {
    if (!state || !replayFrame) return state;
    const frameVehMap = new Map(replayFrame.vehicles.map((v) => [v.id, v]));
    const frameWxMap = new Map(replayFrame.weatherCells.map((w) => [w.id, w]));
    return {
      ...state,
      simTimeLabel: `${replayFrame.simTimeLabel} (REPLAY)`,
      vehicles: state.vehicles.map((v) => {
        const fv = frameVehMap.get(v.id);
        return fv ? { ...v, x: fv.x, y: fv.y, status: fv.status } : v;
      }),
      weatherCells: state.weatherCells.map((w) => {
        const fw = frameWxMap.get(w.id);
        return fw ? { ...w, x: fw.x, y: fw.y } : w;
      }),
    };
  }, [state, replayFrame]);

  if (!state) {
    return (
      <div className="h-screen w-screen bg-slate-950 flex flex-col items-center justify-center gap-3 text-slate-300">
        <Cpu className="w-10 h-10 text-cyan-400 animate-spin" />
        <div className="text-sm font-semibold tracking-wider uppercase text-cyan-300">
          Initializing PathWeave Command Link...
        </div>
        <div className="text-xs text-slate-500">
          Connecting to multi-agent logistics orchestrator on /api/v1/stream
        </div>
      </div>
    );
  }

  const { metrics, liveWeather } = state;

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <a href="#main-content" className="skip-link">
        Skip to tactical workspace
      </a>
      <GovBanner />
      {/* Top Command Header */}
      <header className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-3 lg:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Link to="/" title="Back to Landing Page" className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-teal-500 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Shield className="w-4 h-4 text-slate-950 stroke-[2.5]" />
            </Link>
            <div>
              <div className="text-sm font-bold tracking-wider text-slate-100 flex items-center gap-2">
                PATHWEAVE
                <span
                  className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border font-mono ${
                    connected
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  }`}
                >
                  <Radio className="w-2.5 h-2.5" />
                  {state.simTimeLabel}
                </span>
                <span
                  className={`hidden md:inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border font-mono ${
                    state.satelliteTelemetry?.uplinkStatus === 'CONNECTED'
                      ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  }`}
                  title={state.satelliteTelemetry?.passLabel ?? 'Orbital Satellite Telemetry'}
                >
                  <Satellite className="w-2.5 h-2.5" />
                  {state.satelliteTelemetry?.uplinkStatus === 'CONNECTED' ? 'SAT UPLINK' : 'SAT STANDBY'}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 hidden sm:block">
                Autonomous Emergency Response & Supply Chain Logistics Swarm
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-slate-800 hidden md:block" />

          {/* Scenario Selector + Theater Carousel Launcher */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Select disaster theater scenario"
              value={state.scenarioId}
              onChange={(e) => {
                setFocusedVehicleId(null);
                postJson('/api/v1/scenario', { scenarioId: e.target.value as ScenarioId });
              }}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-200 max-w-[215px]"
            >
              {SCENARIO_CATALOG.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => setShowTheaterModal(true)}
              className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
              title="Browse Disaster Theater Briefing Carousel"
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Theaters</span>
            </button>
            <button
              title="Reset Scenario"
              onClick={() => {
                setFocusedVehicleId(null);
                postJson('/api/v1/scenario', { scenarioId: state.scenarioId });
              }}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Simulation, Map Mode & Autonomy Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Map Mode Switcher */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]">
            <button
              onClick={() => setMapMode('TACTICAL')}
              className={`px-2 py-1 rounded flex items-center gap-1 cursor-pointer ${
                mapMode === 'TACTICAL'
                  ? 'bg-cyan-500/25 text-cyan-200 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapIcon className="w-3 h-3" />
              Tactical Grid
            </button>
            <button
              onClick={() => setMapMode('GEO_LEAFLET')}
              className={`px-2 py-1 rounded flex items-center gap-1 cursor-pointer ${
                mapMode === 'GEO_LEAFLET'
                  ? 'bg-emerald-500/25 text-emerald-200 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Globe2 className="w-3 h-3" />
              Live Geo Map
            </button>
          </div>

          {/* Play / Pause & Step */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5">
            <button
              onClick={() => postJson('/api/v1/control', { running: !state.running })}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                state.running
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {state.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {state.running ? 'Pause' : 'Resume'}
            </button>
            <button
              title="Advance 1 Tick"
              onClick={() => postJson('/api/v1/control', { stepTicks: 1 })}
              className="px-2 py-1 text-xs text-slate-300 hover:text-white cursor-pointer flex items-center gap-1"
            >
              <StepForward className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Speed Selector */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]">
            {([1, 2, 5] as const).map((sp) => (
              <button
                key={sp}
                onClick={() => postJson('/api/v1/control', { speedMultiplier: sp })}
                className={`px-2 py-1 rounded font-mono cursor-pointer ${
                  state.speedMultiplier === sp
                    ? 'bg-cyan-500/25 text-cyan-200 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          {/* Autonomy Mode */}
          <button
            onClick={() =>
              postJson('/api/v1/control', {
                autonomyMode:
                  state.autonomyMode === 'AUTONOMOUS'
                    ? ('SUPERVISED' as AutonomyMode)
                    : ('AUTONOMOUS' as AutonomyMode),
              })
            }
            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              state.autonomyMode === 'AUTONOMOUS'
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
            }`}
            title="Toggle between Full Swarm Autonomy and Human-in-the-Loop Approval"
          >
            <Bot className="w-3.5 h-3.5" />
            {state.autonomyMode === 'AUTONOMOUS' ? 'Autonomous' : 'Supervised'}
            {state.pendingDecisions.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
                {state.pendingDecisions.length}
              </span>
            )}
          </button>

          {/* Tactical Audio Alerts Toggle */}
          <button
            onClick={() => setAudioEnabled((a) => !a)}
            title={audioEnabled ? 'Mute Tactical Audio Alerts' : 'Enable Tactical Audio Alerts'}
            className={`p-1.5 rounded-lg border cursor-pointer transition ${
              audioEnabled
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Save Snapshot + Replay + Shortcuts + Portal Links */}
          <button
            onClick={() => setReplayOpen((r) => !r)}
            title="Timeline Replay Scrubber"
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              replayOpen
                ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-violet-300'
            }`}
          >
            <History className="w-3 h-3" />
            <span className="hidden xl:inline">Replay</span>
          </button>
          <button
            onClick={() => setShowShortcuts((s) => !s)}
            title="Keyboard Shortcuts (K)"
            className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleSaveSnapshot}
            title="Save Mission Snapshot to History"
            className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-emerald-500/20 border border-slate-800 hover:border-emerald-500/40 text-[11px] font-medium text-emerald-300 flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3 h-3" />
            {savedToast ? 'Saved!' : 'Save'}
          </button>
          <Link
            to="/drills"
            title="AI Crisis Drills & Recovery Plans"
            className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-cyan-200 flex items-center gap-1"
          >
            <BrainCircuit className="w-3 h-3" />
            <span className="hidden xl:inline">Drills</span>
          </Link>
          <Link
            to="/history"
            title="Saved Missions & Notes"
            className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-200 flex items-center gap-1"
          >
            <Bookmark className="w-3 h-3" />
            <span className="hidden xl:inline">History</span>
          </Link>
          <Link
            to="/profile"
            title="Commander Profile"
            className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300"
          >
            <User className="w-3.5 h-3.5" />
          </Link>
          <ThemeToggle compact />
        </div>
      </header>

      {/* KPI Telemetry Strip (including Live Open-Meteo Feed) */}
      <div className="shrink-0 bg-slate-900/50 border-b border-slate-800/80 px-3 lg:px-4 py-1.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
          <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400">Supply Fulfillment</div>
            <div className="font-bold text-slate-100 truncate">
              {metrics.fulfillmentRatePct}%{' '}
              <span className="text-[10px] font-normal text-slate-400">
                ({metrics.totalUnitsDelivered}/{metrics.totalUnitsNeeded})
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
          <Truck className="w-4 h-4 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400">Active Convoys</div>
            <div className="font-bold text-slate-100 truncate">
              {metrics.activeConvoys}{' '}
              <span className="text-[10px] font-normal text-slate-400">
                en route • {metrics.idleVehicles} ready
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
          <Route className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400">Route Integrity</div>
            <div className="font-bold text-slate-100 truncate">
              {metrics.safeRouteIntegrityPct}%{' '}
              <span className="text-[10px] font-normal text-rose-300">
                ({metrics.blockedEdges} severed)
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-4 h-4 text-violet-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400">Dynamic Reroutes</div>
            <div className="font-bold text-slate-100 truncate">
              {metrics.reroutesExecuted}{' '}
              <span className="text-[10px] font-normal text-slate-400">
                • ETA {metrics.avgDeliveryEtaMin}m
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
          <Users className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400">Population Covered</div>
            <div className="font-bold text-slate-100 truncate">
              {metrics.populationServed.toLocaleString()}{' '}
              <span className="text-[10px] font-normal text-slate-400">
                / {metrics.totalPopulation.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        <button
          onClick={syncLiveWeather}
          title="Click to sync live satellite & meteorological telemetry"
          className="flex items-center gap-2 bg-slate-950/60 hover:bg-slate-900 border border-sky-500/30 rounded-lg px-2.5 py-1.5 text-left cursor-pointer transition"
        >
          <CloudSun className="w-4 h-4 text-sky-300 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] text-sky-300 flex items-center gap-1">
              {state.satelliteTelemetry?.uplinkStatus === 'CONNECTED'
                ? 'Sat + Wx Live'
                : liveWeather.source === 'OPEN_METEO_API'
                  ? 'Live Wx Feed'
                  : 'Wx Model'}
            </div>
            <div className="font-bold text-slate-100 truncate">
              {liveWeather.temperatureC}°C • {liveWeather.windSpeedKmh}km/h •{' '}
              {state.satelliteTelemetry?.uavVisibilityKm ?? 8.5}km vis
            </div>
          </div>
        </button>
      </div>

      {/* Live Emergency Ticker & Mission Objectives Bar */}
      <div className="shrink-0 bg-slate-950/90 border-b border-slate-800/80 px-3 lg:px-4 py-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 font-bold text-[9px] uppercase tracking-wider shrink-0">
            Live Feed
          </span>
          <span className="text-slate-300 truncate">
            {state.messages[0]
              ? `[${state.messages[0].from} → ${state.messages[0].to}] ${state.messages[0].title}: ${state.messages[0].detail}`
              : 'Monitoring regional emergency telemetry...'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {[
            {
              label: '≥75% Relief',
              done: metrics.fulfillmentRatePct >= 75,
            },
            {
              label: 'Zero Blocked Orders',
              done: state.orders.filter((o) => o.status === 'BLOCKED').length === 0,
            },
            {
              label: 'All Hubs >1h Reserve',
              done: state.hubs.every((h) => h.depletionHoursLeft >= 1),
            },
          ].map((obj) => (
            <span
              key={obj.label}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium ${
                obj.done
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <CheckCircle2 className="w-2.5 h-2.5" />
              {obj.label}
            </span>
          ))}
        </div>
      </div>

      {/* Timeline Replay Scrubber (when active) */}
      {replayOpen && (
        <ReplayBar onSelectFrame={setReplayFrame} onClose={() => setReplayOpen(false)} />
      )}

      {/* Main Workspace Split */}
      <main id="main-content" tabIndex={-1} className="flex-1 min-h-0 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* Left/Center: Dual Map + Interactive Swarm Carousels */}
        <section className="lg:col-span-7 xl:col-span-8 flex flex-col gap-2.5 min-h-0">
          <div className="flex-1 min-h-0">
            {mapMode === 'TACTICAL' ? (
              <TacticalMap
                state={mapDisplayState ?? state}
                focusedVehicleId={focusedVehicleId}
                onSpawnFloodAt={(x, y) =>
                  postJson(
                    '/api/v1/chaos',
                    { type: 'FLASH_FLOOD', x, y },
                    { kind: 'warning', title: 'Flash flood cell deployed on map' }
                  )
                }
                onToggleEdge={(edgeId) =>
                  postJson(
                    `/api/v1/edges/${edgeId}/toggle`,
                    {},
                    { kind: 'info', title: `Corridor ${edgeId} status toggled` }
                  )
                }
                onDemandSpikeHub={(hubId) =>
                  postJson(
                    '/api/v1/chaos',
                    { type: 'DEMAND_SPIKE', hubId },
                    { kind: 'warning', title: 'Casualty surge injected' }
                  )
                }
              />
            ) : (
              <LeafletGeoMap
                state={mapDisplayState ?? state}
                focusedVehicleId={focusedVehicleId}
                onSpawnFloodAt={(x, y) =>
                  postJson(
                    '/api/v1/chaos',
                    { type: 'FLASH_FLOOD', x, y },
                    { kind: 'warning', title: 'Flash flood cell deployed on Geo Map' }
                  )
                }
                onToggleEdge={(edgeId) =>
                  postJson(
                    `/api/v1/edges/${edgeId}/toggle`,
                    {},
                    { kind: 'info', title: `Corridor ${edgeId} status toggled` }
                  )
                }
              />
            )}
          </div>

          <SwarmBottomCarousels
            state={state}
            focusedVehicleId={focusedVehicleId}
            onFocusVehicle={setFocusedVehicleId}
            onVehicleAction={(vehicleId, action) =>
              postJson(`/api/v1/vehicles/${vehicleId}/action`, { action })
            }
            onQuickDispatchHub={(hubId, supply, priority) =>
              postJson('/api/v1/orders', { hubId, supply, quantity: 30, priority })
            }
            onDemandSpikeHub={(hubId) =>
              postJson('/api/v1/chaos', { type: 'DEMAND_SPIKE', hubId })
            }
          />
        </section>

        {/* Right: Multi-Agent Swarm Brain & Operations Console */}
        <aside className="lg:col-span-5 xl:col-span-4 flex flex-col bg-slate-900/60 border border-slate-800/90 rounded-xl overflow-hidden min-h-0">
          {/* Console Tabs */}
          <div
            role="tablist"
            aria-label="Swarm operations console tabs"
            className="shrink-0 flex items-center bg-slate-900 border-b border-slate-800 px-1.5 pt-1.5 gap-1 overflow-x-auto"
          >
            {(
              [
                { id: 'COMMS', label: 'Swarm', icon: <Bot className="w-3.5 h-3.5" /> },
                { id: 'INTEL', label: 'Intel & Lab', icon: <Network className="w-3.5 h-3.5" /> },
                { id: 'ORDERS', label: 'Orders', icon: <Truck className="w-3.5 h-3.5" /> },
                { id: 'SUPPLIERS', label: 'Suppliers', icon: <Warehouse className="w-3.5 h-3.5" /> },
                { id: 'CHAOS', label: 'Chaos', icon: <Flame className="w-3.5 h-3.5" /> },
                { id: 'SITREP', label: 'SITREP', icon: <Activity className="w-3.5 h-3.5" /> },
                { id: 'API', label: 'API & Wx', icon: <Server className="w-3.5 h-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={rightTab === t.id}
                onClick={() => setRightTab(t.id)}
                className={`px-2.5 py-2 text-[11px] font-semibold rounded-t-lg border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                  rightTab === t.id
                    ? 'border-cyan-400 text-cyan-200 bg-slate-950/60'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.icon}
                {t.label}
                {t.id === 'COMMS' && state.pendingDecisions.length > 0 && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                )}
              </button>
            ))}
          </div>

          {rightTab === 'COMMS' ? (
            <SwarmCommsPanel
              messages={state.messages}
              pendingDecisions={state.pendingDecisions}
              onApproveDecision={(id) => postJson(`/api/v1/decisions/${id}/approve`, {})}
              onRejectDecision={(id) => postJson(`/api/v1/decisions/${id}/reject`, {})}
            />
          ) : rightTab === 'INTEL' ? (
            <SwarmIntelLab
              state={state}
              onQuickDispatch={(hubId, supply, quantity, priority) =>
                postJson('/api/v1/orders', { hubId, supply, quantity, priority })
              }
            />
          ) : rightTab === 'API' ? (
            <ApiExplorerPanel state={state} onSyncLiveWeather={syncLiveWeather} />
          ) : (
            <OperationsDrawer
              state={state}
              activeTab={rightTab}
              onCreateOrder={(payload: {
                hubId: string;
                supply: SupplyType;
                quantity: number;
                priority: PriorityLevel;
              }) =>
                postJson('/api/v1/orders', payload, {
                  kind: 'success',
                  title: `Priority order queued (${payload.quantity} ${payload.supply})`,
                })
              }
              onInjectChaos={(payload) =>
                postJson('/api/v1/chaos', payload, {
                  kind: 'warning',
                  title: `Disruption triggered: ${payload.type}`,
                })
              }
              onToggleDepot={(depotId) =>
                postJson(
                  `/api/v1/depots/${depotId}/toggle`,
                  {},
                  { kind: 'info', title: `Depot ${depotId} toggled` }
                )
              }
            />
          )}
        </aside>
      </main>

      {showTheaterModal && (
        <TheaterCarouselModal
          currentScenarioId={state.scenarioId}
          onSelectScenario={(id) => {
            setFocusedVehicleId(null);
            setReplayFrame(null);
            postJson('/api/v1/scenario', { scenarioId: id }, { kind: 'info', title: `Deployed to theater: ${id}` });
          }}
          onClose={() => setShowTheaterModal(false)}
        />
      )}

      {showShortcuts && (
        <div
          className="fixed inset-0 z-[2200] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard Shortcuts"
            className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                <Keyboard className="w-4 h-4" />
                Commander Shortcuts
              </span>
              <button
                onClick={() => setShowShortcuts(false)}
                aria-label="Close keyboard shortcuts"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-2">
              {[
                ['Space', 'Play / Pause live swarm simulation'],
                ['S', 'Advance simulation by +1 tick'],
                ['M', 'Switch Tactical Grid ↔ Live Geo Map'],
                ['K / ?', 'Toggle this keyboard shortcuts panel'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <span className="text-slate-300">{desc}</span>
                  <kbd className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-cyan-200">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default App;
