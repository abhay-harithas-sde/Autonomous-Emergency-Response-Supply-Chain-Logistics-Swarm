import React from 'react';
import { Link } from 'react-router-dom';
import { SCENARIO_CATALOG } from '@shared/scenarios';
import { AutonomyMode, ScenarioId, SimulationState } from '@shared/types';
import { ThemeToggle } from './ThemeToggle';
import {
  Bookmark,
  Bot,
  BrainCircuit,
  Globe2,
  History,
  Keyboard,
  Map as MapIcon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Satellite,
  Save,
  Shield,
  StepForward,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface CommandHeaderProps {
  state: SimulationState;
  connected: boolean;
  mapMode: 'TACTICAL' | 'GEO_LEAFLET';
  audioEnabled: boolean;
  replayOpen: boolean;
  savedToast: boolean;
  onSelectScenario: (id: ScenarioId) => void;
  onOpenTheaters: () => void;
  onSetMapMode: (mode: 'TACTICAL' | 'GEO_LEAFLET') => void;
  onControl: (payload: Record<string, unknown>) => void;
  onToggleAudio: () => void;
  onToggleReplay: () => void;
  onToggleShortcuts: () => void;
  onSaveSnapshot: () => void;
}

/**
 * Top Command Center bar with scenario selection, map view toggles, playback
 * speed controls, autonomous/supervised switch, and portal navigation actions.
 */
export const CommandHeader: React.FC<CommandHeaderProps> = ({
  state,
  connected,
  mapMode,
  audioEnabled,
  replayOpen,
  savedToast,
  onSelectScenario,
  onOpenTheaters,
  onSetMapMode,
  onControl,
  onToggleAudio,
  onToggleReplay,
  onToggleShortcuts,
  onSaveSnapshot,
}) => {
  return (
    <header className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-3 lg:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/"
            title="Back to Landing Page"
            aria-label="Back to PathWeave landing page"
            className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-teal-500 flex items-center justify-center shadow-lg shadow-cyan-500/20"
          >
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
              Autonomous Emergency Response &amp; Supply Chain Logistics Swarm
            </div>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800 hidden md:block" />

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Select disaster theater scenario"
            value={state.scenarioId}
            onChange={(e) => onSelectScenario(e.target.value as ScenarioId)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-medium text-cyan-200 max-w-[215px]"
          >
            {SCENARIO_CATALOG.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
          <button
            onClick={onOpenTheaters}
            className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
            title="Browse Disaster Theater Briefing Carousel"
          >
            <Globe2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Theaters</span>
          </button>
          <button
            title="Reset Scenario"
            aria-label="Reset active disaster scenario"
            onClick={() => onSelectScenario(state.scenarioId)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Map view mode"
          className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]"
        >
          <button
            aria-pressed={mapMode === 'TACTICAL'}
            onClick={() => onSetMapMode('TACTICAL')}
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
            aria-pressed={mapMode === 'GEO_LEAFLET'}
            onClick={() => onSetMapMode('GEO_LEAFLET')}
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

        <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5">
          <button
            aria-pressed={state.running}
            onClick={() => onControl({ running: !state.running })}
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
            aria-label="Advance simulation by 1 tick"
            onClick={() => onControl({ stepTicks: 1 })}
            className="px-2 py-1 text-xs text-slate-300 hover:text-white cursor-pointer flex items-center gap-1"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          role="group"
          aria-label="Simulation speed"
          className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[11px]"
        >
          {([1, 2, 5] as const).map((sp) => (
            <button
              key={sp}
              aria-pressed={state.speedMultiplier === sp}
              onClick={() => onControl({ speedMultiplier: sp })}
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

        <button
          aria-pressed={state.autonomyMode === 'SUPERVISED'}
          onClick={() =>
            onControl({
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

        <button
          onClick={onToggleAudio}
          aria-label={audioEnabled ? 'Mute tactical audio alerts' : 'Enable tactical audio alerts'}
          aria-pressed={audioEnabled}
          title={audioEnabled ? 'Mute Tactical Audio Alerts' : 'Enable Tactical Audio Alerts'}
          className={`p-1.5 rounded-lg border cursor-pointer transition ${
            audioEnabled
              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>

        <button
          onClick={onToggleReplay}
          aria-pressed={replayOpen}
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
          onClick={onToggleShortcuts}
          aria-label="Open keyboard shortcuts dialog"
          title="Keyboard Shortcuts (K)"
          className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onSaveSnapshot}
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
          aria-label="Open commander profile and settings"
          title="Commander Profile"
          className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300"
        >
          <User className="w-3.5 h-3.5" />
        </Link>
        <ThemeToggle compact />
      </div>
    </header>
  );
};
