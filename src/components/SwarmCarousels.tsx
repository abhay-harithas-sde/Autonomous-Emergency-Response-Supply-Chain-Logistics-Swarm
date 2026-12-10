import React, { useState } from 'react';
import {
  AgentId,
  PriorityLevel,
  ReliefHub,
  ScenarioId,
  ScenarioMeta,
  SimulationState,
  SUPPLY_META,
  SupplyType,
  Vehicle,
} from '@shared/types';
import { SCENARIO_CATALOG, xyToLatLng } from '@shared/scenarios';
import { Carousel } from './Carousel';
import {
  Bot,
  Crosshair,
  Fuel,
  Globe2,
  Hospital,
  MapPin,
  Plane,
  RotateCcw,
  Send,
  ShieldAlert,
  Truck,
  Zap,
} from 'lucide-react';

interface SwarmBottomCarouselsProps {
  state: SimulationState;
  focusedVehicleId: string | null;
  onFocusVehicle: (vehicleId: string | null) => void;
  onVehicleAction: (vehicleId: string, action: 'REFUEL' | 'RECALL') => void;
  onQuickDispatchHub: (hubId: string, supply: SupplyType, priority: PriorityLevel) => void;
  onDemandSpikeHub: (hubId: string) => void;
}

/** Interactive bottom dock carousels cycling through live fleet units, relief hubs, and agent telemetry. */
export const SwarmBottomCarousels: React.FC<SwarmBottomCarouselsProps> = ({
  state,
  focusedVehicleId,
  onFocusVehicle,
  onVehicleAction,
  onQuickDispatchHub,
  onDemandSpikeHub,
}) => {
  const [deck, setDeck] = useState<'HUBS' | 'FLEET' | 'AGENTS'>('FLEET');

  const agentCards: {
    id: AgentId;
    role: string;
    specialty: string;
    color: string;
  }[] = [
    {
      id: 'SENTINEL-WX',
      role: 'Weather & Hazard Sentinel',
      specialty: 'Tracks cyclone/flood polygons + live weather sync',
      color: 'border-sky-500/40 text-sky-300',
    },
    {
      id: 'BROKER-INV',
      role: 'Regional Supplier Broker',
      specialty: 'Balances depot reserves & cold-chain allocation',
      color: 'border-emerald-500/40 text-emerald-300',
    },
    {
      id: 'PATHFINDER-NAV',
      role: 'Hazard-Aware A* Navigator',
      specialty: 'Real-time detour computation & air-corridor bypass',
      color: 'border-violet-500/40 text-violet-300',
    },
    {
      id: 'DISPATCH-FLT',
      role: 'Fleet & Convoy Coordinator',
      specialty: 'Multi-modal Truck/Reefer/Amphib/UAV orchestration',
      color: 'border-amber-500/40 text-amber-300',
    },
    {
      id: 'ORCHESTRATOR-CMD',
      role: 'Swarm Triage Commander',
      specialty: 'Priority resolution, HITL gating & AI SITREP',
      color: 'border-cyan-500/40 text-cyan-300',
    },
  ];

  const deckTabs = (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => setDeck('FLEET')}
        className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer border ${
          deck === 'FLEET'
            ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
        }`}
      >
        <Truck className="w-3 h-3" />
        Fleet Telemetry ({state.vehicles.length})
      </button>
      <button
        onClick={() => setDeck('HUBS')}
        className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer border ${
          deck === 'HUBS'
            ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
        }`}
      >
        <Hospital className="w-3 h-3" />
        Relief Hubs ({state.hubs.length})
      </button>
      <button
        onClick={() => setDeck('AGENTS')}
        className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer border ${
          deck === 'AGENTS'
            ? 'bg-violet-500/20 border-violet-500/40 text-violet-200'
            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
        }`}
      >
        <Bot className="w-3 h-3" />
        Swarm Agents (5)
      </button>
    </div>
  );

  return (
    <div className="shrink-0 bg-slate-900/75 border border-slate-800 rounded-xl p-2.5">
      {deck === 'FLEET' && (
        <Carousel<Vehicle>
          items={state.vehicles}
          keyExtractor={(v) => v.id}
          cardsPerView={3}
          autoPlayMs={5500}
          title={deckTabs}
          renderItem={(v) => {
            const [lat, lng] = xyToLatLng(v.x, v.y, state.geoAnchor);
            const isFocused = focusedVehicleId === v.id;
            const order = state.orders.find((o) => o.id === v.assignedOrderId);
            return (
              <div
                className={`p-2.5 rounded-lg border text-xs space-y-1.5 transition ${
                  isFocused
                    ? 'bg-cyan-950/30 border-cyan-400 shadow-lg shadow-cyan-500/10'
                    : 'bg-slate-950/85 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                    {v.canFly ? (
                      <Plane className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <Truck className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>{v.callsign}</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                      v.status === 'EN_ROUTE'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {v.status}
                  </span>
                </div>

                <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-2.5 h-2.5 text-cyan-400" />
                    {lat.toFixed(3)}°, {lng.toFixed(3)}°
                  </span>
                  <span>Fuel {v.fuelPct}%</span>
                </div>

                <div className="h-1 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      v.fuelPct < 35 ? 'bg-rose-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${v.fuelPct}%` }}
                  />
                </div>

                <div className="text-[10px] text-slate-300 truncate">
                  {order
                    ? `→ ${order.hubName} (${order.quantity} ${SUPPLY_META[order.supply].short})`
                    : `${v.type.replace('_', ' ')} • ${v.totalDeliveries} deliveries`}
                </div>

                <div className="flex items-center gap-1 pt-0.5">
                  <button
                    onClick={() => onFocusVehicle(isFocused ? null : v.id)}
                    className={`flex-1 py-1 rounded text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer border ${
                      isFocused
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Crosshair className="w-2.5 h-2.5" />
                    {isFocused ? 'Focused' : 'Track'}
                  </button>
                  <button
                    onClick={() => onVehicleAction(v.id, 'REFUEL')}
                    title="Field Refuel to 100%"
                    className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-emerald-300 hover:bg-emerald-500/15 text-[10px] cursor-pointer flex items-center gap-1"
                  >
                    <Fuel className="w-2.5 h-2.5" />
                  </button>
                  {v.status === 'EN_ROUTE' && (
                    <button
                      onClick={() => onVehicleAction(v.id, 'RECALL')}
                      title="Recall to Depot"
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-amber-300 hover:bg-amber-500/15 text-[10px] cursor-pointer flex items-center gap-1"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      {deck === 'HUBS' && (
        <Carousel<ReliefHub>
          items={state.hubs}
          keyExtractor={(h) => h.id}
          cardsPerView={3}
          title={deckTabs}
          renderItem={(hub) => {
            const rem = Object.values(hub.needs).reduce((a, b) => a + b, 0);
            const del = Object.values(hub.delivered).reduce((a, b) => a + b, 0);
            const pct = rem + del > 0 ? Math.round((del / (rem + del)) * 100) : 100;
            const topNeed = (Object.entries(hub.needs) as [SupplyType, number][])
              .filter(([, q]) => q > 0)
              .sort((a, b) => b[1] - a[1])[0];

            return (
              <div className="p-2.5 rounded-lg bg-slate-950/85 border border-slate-800 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100 truncate">{hub.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                      rem === 0
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : hub.priority === 'CRITICAL'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {rem === 0 ? 'SUPPLIED' : `${hub.depletionHoursLeft}h LEFT`}
                  </span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Pop: {hub.population.toLocaleString()}</span>
                  <span>
                    {pct}% met ({rem} left)
                  </span>
                </div>
                <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      pct === 100 ? 'bg-emerald-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    onClick={() =>
                      onQuickDispatchHub(
                        hub.id,
                        topNeed ? topNeed[0] : 'MEDICAL_KITS',
                        'CRITICAL'
                      )
                    }
                    className="flex-1 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Send className="w-2.5 h-2.5" />
                    Dispatch {topNeed ? SUPPLY_META[topNeed[0]].short : 'MED'}
                  </button>
                  <button
                    onClick={() => onDemandSpikeHub(hub.id)}
                    title="Simulate Surge Demand"
                    className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-[10px] cursor-pointer flex items-center gap-1"
                  >
                    <Zap className="w-2.5 h-2.5" />
                    Surge
                  </button>
                </div>
              </div>
            );
          }}
        />
      )}

      {deck === 'AGENTS' && (
        <Carousel
          items={agentCards}
          keyExtractor={(a) => a.id}
          cardsPerView={3}
          autoPlayMs={6000}
          title={deckTabs}
          renderItem={(ag) => {
            const actions = state.metrics.agentActionsCount[ag.id] ?? 0;
            const latest = state.messages.find((m) => m.from === ag.id);
            return (
              <div
                className={`p-2.5 rounded-lg bg-slate-950/90 border text-xs space-y-1.5 ${ag.color}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[11px]">{ag.id}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 text-[9px] font-mono">
                    {actions} ops
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-200">{ag.role}</div>
                <div className="text-[10px] text-slate-400 line-clamp-1">{ag.specialty}</div>
                <div className="text-[10px] text-slate-300 bg-slate-900/90 rounded px-2 py-1 truncate">
                  {latest ? latest.title : 'Standing by on swarm bus'}
                </div>
              </div>
            );
          }}
        />
      )}
    </div>
  );
};

interface TheaterCarouselModalProps {
  currentScenarioId: ScenarioId;
  onSelectScenario: (id: ScenarioId) => void;
  onClose: () => void;
}

/** Modal scenario selector carousel for switching active disaster theater simulations. */
export const TheaterCarouselModal: React.FC<TheaterCarouselModalProps> = ({
  currentScenarioId,
  onSelectScenario,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close disaster theater carousel"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm cursor-default"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Disaster Theater & Mission Briefing Carousel"
        className="relative z-10 w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-2">
              <Globe2 className="w-4 h-4" />
              Disaster Theater & Mission Briefing Carousel
            </h2>
            <p className="text-xs text-slate-400">
              Select a live emergency theater calibrated with real-world coordinates and live meteorological telemetry.
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
          >
            Close
          </button>
        </div>

        <Carousel<ScenarioMeta>
          items={SCENARIO_CATALOG}
          keyExtractor={(s) => s.id}
          cardsPerView={2}
          renderItem={(sc) => {
            const active = sc.id === currentScenarioId;
            return (
              <div
                className={`h-full p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-cyan-950/30 border-cyan-400'
                    : 'bg-slate-950/90 border-slate-800'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                      {sc.severityBadge}
                    </span>
                    <span className="text-[11px] font-mono text-amber-300 flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" />
                      Threat {sc.threatScore}/100
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-100">{sc.name}</div>
                  <div className="text-[11px] text-cyan-300 font-mono">{sc.regionLabel}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{sc.description}</p>
                  <div className="text-[11px] text-slate-400 font-medium">{sc.assetsSummary}</div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {sc.highlights.map((h) => (
                      <span
                        key={h}
                        className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] text-slate-300"
                      >
                        {h}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => {
                    onSelectScenario(sc.id);
                    onClose();
                  }}
                  className={`w-full py-2 rounded-lg text-xs font-semibold cursor-pointer transition ${
                    active
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                  }`}
                >
                  {active ? 'Re-Deploy Active Theater' : 'Deploy Swarm to Theater'}
                </button>
              </div>
            );
          }}
        />
      </div>
    </div>
  );
};
