import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './context/AuthContext';
import {
  PriorityLevel,
  ReplayFrame,
  SimulationState,
  SupplyType,
} from '@shared/types';
import { TacticalMap } from './components/TacticalMap';
import { GovBanner } from './components/GovBanner';
import { CommandHeader } from './components/CommandHeader';
import { TelemetryStrip } from './components/TelemetryStrip';
import { LeafletGeoMap } from './components/LeafletGeoMap';
import { SwarmCommsPanel } from './components/SwarmCommsPanel';
import { OperationsDrawer } from './components/OperationsDrawer';
import { ApiExplorerPanel } from './components/ApiExplorerPanel';
import { SwarmIntelLab } from './components/SwarmIntelLab';
import { ReplayBar } from './components/ReplayBar';
import { ToastItem, ToastStack } from './components/ToastStack';
import { applySimulationStreamPayload, type SimulationDeltaPayload } from './components/sseDelta';
import {
  SwarmBottomCarousels,
  TheaterCarouselModal,
} from './components/SwarmCarousels';
import { playTacticalTone } from './utils/audioAlerts';
import {
  Activity,
  Bot,
  Cpu,
  Flame,
  Keyboard,
  Network,
  Server,
  Truck,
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

  useEffect(() => {
    audioRef.current = audioEnabled;
  }, [audioEnabled]);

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
          const raw = JSON.parse(ev.data) as SimulationState | SimulationDeltaPayload;
          setState((prev) => {
            const next = applySimulationStreamPayload(prev, raw);
            if (!next) return prev;
            const topMsg = next.messages[0];
            if (topMsg && topMsg.id !== lastMsgIdRef.current) {
              lastMsgIdRef.current = topMsg.id;
              if (audioRef.current) {
                if (topMsg.severity === 'critical') playTacticalTone('CRITICAL');
                else if (topMsg.type === 'REROUTE_EXEC') playTacticalTone('REROUTE');
                else if (topMsg.severity === 'success') playTacticalTone('DELIVERED');
              }
            }
            try {
              sessionStorage.setItem('pathweave_cached_state', JSON.stringify(next));
            } catch {
              // Ignore quota limits cleanly
            }
            return next;
          });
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
      .catch(() => {
        try {
          const cached = sessionStorage.getItem('pathweave_cached_state');
          if (cached) setState(JSON.parse(cached) as SimulationState);
        } catch {
          // ignore storage unavailability
        }
      });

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

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <a href="#main-content" className="skip-link">
        Skip to tactical workspace
      </a>
      <GovBanner />
      <CommandHeader
        state={state}
        connected={connected}
        mapMode={mapMode}
        audioEnabled={audioEnabled}
        replayOpen={replayOpen}
        savedToast={savedToast}
        onSelectScenario={(scenarioId) => {
          setFocusedVehicleId(null);
          void postJson('/api/v1/scenario', { scenarioId });
        }}
        onOpenTheaters={() => setShowTheaterModal(true)}
        onSetMapMode={setMapMode}
        onControl={(payload) => void postJson('/api/v1/control', payload)}
        onToggleAudio={() => setAudioEnabled((a) => !a)}
        onToggleReplay={() => setReplayOpen((r) => !r)}
        onToggleShortcuts={() => setShowShortcuts((s) => !s)}
        onSaveSnapshot={() => void handleSaveSnapshot()}
      />
      <TelemetryStrip state={state} onSyncLiveWeather={() => void syncLiveWeather()} />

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
                id={`tab-${t.id}`}
                role="tab"
                aria-selected={rightTab === t.id}
                aria-controls="console-tabpanel"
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

          <div
            id="console-tabpanel"
            role="tabpanel"
            aria-labelledby={`tab-${rightTab}`}
            className="flex-1 min-h-0 flex flex-col"
          >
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
          </div>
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
        <div className="fixed inset-0 z-[2200] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close keyboard shortcuts"
            onClick={() => setShowShortcuts(false)}
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm cursor-default"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard Shortcuts"
            className="relative z-10 w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 text-xs shadow-2xl"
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
