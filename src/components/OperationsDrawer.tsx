import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  AgentId,
  PriorityLevel,
  SimulationState,
  SUPPLY_META,
  SupplyType,
} from '@shared/types';
import {
  Activity,
  AlertOctagon,
  Flame,
  KeyRound,
  Package,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Truck,
  Waves,
} from 'lucide-react';

interface BriefingData {
  mode: 'GEMINI_AI' | 'SWARM_SYNTHESIS';
  generatedAt: string;
  headline: string;
  summary: string;
  risks: string[];
  recommendations: string[];
}

interface OperationsDrawerProps {
  state: SimulationState;
  activeTab: 'COMMS' | 'ORDERS' | 'SUPPLIERS' | 'CHAOS' | 'SITREP';
  onCreateOrder: (payload: {
    hubId: string;
    supply: SupplyType;
    quantity: number;
    priority: PriorityLevel;
  }) => void;
  onInjectChaos: (payload: {
    type: 'FLASH_FLOOD' | 'BRIDGE_COLLAPSE' | 'DEMAND_SPIKE' | 'DEPOT_OUTAGE' | 'CLEAR_MANUAL';
  }) => void;
  onToggleDepot: (depotId: string) => void;
}

export const OperationsDrawer: React.FC<OperationsDrawerProps> = ({
  state,
  activeTab,
  onCreateOrder,
  onInjectChaos,
  onToggleDepot,
}) => {
  const { apiFetch } = useAuth();
  const [hubId, setHubId] = useState(state.hubs[0]?.id ?? 'HUB-1');
  const [supply, setSupply] = useState<SupplyType>('COLD_CHAIN_MEDS');
  const [quantity, setQuantity] = useState(30);
  const [priority, setPriority] = useState<PriorityLevel>('CRITICAL');

  const [question, setQuestion] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [briefing, setBriefing] = useState<BriefingData | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);

  const handleGenerateBriefing = async () => {
    setLoadingBriefing(true);
    try {
      const res = await apiFetch('/api/v1/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: question.trim() || undefined,
          apiKey: geminiKey.trim() || undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as BriefingData;
        setBriefing(data);
      }
    } finally {
      setLoadingBriefing(false);
    }
  };

  if (activeTab === 'ORDERS') {
    return (
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Active Fleet Telemetry */}
        <div>
          <h3 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 text-cyan-400" />
            Autonomous Fleet ({state.vehicles.length} Assets)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {state.vehicles.map((v) => (
              <div
                key={v.id}
                className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">{v.callsign}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      v.status === 'EN_ROUTE'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : v.status === 'IDLE'
                          ? 'bg-slate-800 text-slate-400'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {v.status}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  <span>{v.type.replace('_', ' ')}</span>
                  <span>Fuel {v.fuelPct}% • {v.totalDeliveries} deliv</span>
                </div>
                {v.cargo.length > 0 && (
                  <div className="text-[10px] text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                    Carrying: {v.cargo.map((c) => `${c.quantity} ${SUPPLY_META[c.supply].short}`).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Relief Orders Queue */}
        <div>
          <h3 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-emerald-400" />
            Relief Orders ({state.orders.length})
          </h3>
          <div className="space-y-2">
            {state.orders.slice(0, 18).map((o) => {
              const meta = SUPPLY_META[o.supply];
              const statusStyle =
                o.status === 'DELIVERED'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : o.status === 'BLOCKED'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : o.status === 'REROUTED'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';

              return (
                <div
                  key={o.id}
                  className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-100 truncate">
                      {o.id} • {o.hubName}
                    </div>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${statusStyle}`}>
                      {o.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-[10px]">
                      {o.quantity} {meta.unit} {meta.short}
                    </span>
                    <span className="text-slate-400">•</span>
                    <span className={o.priority === 'CRITICAL' ? 'text-rose-400 font-semibold' : 'text-amber-300'}>
                      {o.priority}
                    </span>
                    {o.assignedVehicleCallsign && (
                      <>
                        <span className="text-slate-500">•</span>
                        <span className="text-cyan-300">{o.assignedVehicleCallsign}</span>
                      </>
                    )}
                    {typeof o.routeSafetyScore === 'number' && o.status !== 'DELIVERED' && (
                      <span className="text-slate-400">
                        ({o.routeSafetyScore}% safe • {o.etaMinutes ?? '?'}m)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">{o.reasoning}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'SUPPLIERS') {
    const supplies: SupplyType[] = [
      'COLD_CHAIN_MEDS',
      'MEDICAL_KITS',
      'CLEAN_WATER',
      'MRE_RATIONS',
      'GENERATORS',
      'SHELTER_TARPS',
    ];
    return (
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <div className="text-xs text-slate-400">
          BROKER-INV continuously balances regional warehouse stock, cold-chain certification, and safety reserves.
        </div>
        {state.depots.map((d) => (
          <div
            key={d.id}
            className={`p-3 rounded-lg border text-xs space-y-2 ${
              d.online
                ? 'bg-slate-900/80 border-slate-800'
                : 'bg-rose-950/20 border-rose-500/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-100">{d.name}</div>
                <div className="text-[10px] text-slate-400">
                  {d.region} • Reliability {Math.round(d.reliability * 100)}% •{' '}
                  {d.coldChainCapable ? 'Cold-Chain Certified' : 'Standard Dry'}
                </div>
              </div>
              <button
                onClick={() => onToggleDepot(d.id)}
                title="Click to toggle supplier online/offline"
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer border transition ${
                  d.online
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-rose-500/20 hover:border-rose-500/40 hover:text-rose-200'
                    : 'bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-emerald-500/20 hover:border-emerald-500/40 hover:text-emerald-200'
                }`}
              >
                {d.online ? 'ONLINE (Toggle)' : 'OFFLINE (Restore)'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {supplies.map((s) => {
                const avail = Math.max(0, d.inventory[s] - d.reserved[s]);
                return (
                  <div key={s} className="bg-slate-950/80 border border-slate-800/80 rounded px-2 py-1">
                    <div className="text-[10px] text-slate-400">{SUPPLY_META[s].short}</div>
                    <div className="font-mono font-semibold text-slate-100">
                      {avail}
                      {d.reserved[s] > 0 && (
                        <span className="text-[9px] text-amber-400 ml-1">({d.reserved[s]} res)</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (activeTab === 'CHAOS') {
    return (
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Chaos & Disruption Simulator */}
        <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2.5">
          <div className="text-xs font-semibold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
            <Flame className="w-4 h-4" />
            Inject Live Disaster Disruption
          </div>
          <p className="text-[11px] text-slate-400">
            Test real-time multi-agent collaboration by injecting sudden hazards. Watch SENTINEL-WX, BROKER-INV, and PATHFINDER-NAV respond immediately.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onInjectChaos({ type: 'FLASH_FLOOD' })}
              className="p-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Waves className="w-3.5 h-3.5" />
              Spawn Flash Flood
            </button>
            <button
              onClick={() => onInjectChaos({ type: 'BRIDGE_COLLAPSE' })}
              className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Collapse Bridge
            </button>
            <button
              onClick={() => onInjectChaos({ type: 'DEMAND_SPIKE' })}
              className="p-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              Casualty Surge
            </button>
            <button
              onClick={() => onInjectChaos({ type: 'DEPOT_OUTAGE' })}
              className="p-2 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/35 text-purple-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              Knock Depot Offline
            </button>
          </div>
          <button
            onClick={() => onInjectChaos({ type: 'CLEAR_MANUAL' })}
            className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Restore Outages & Clear Manual Roadblocks
          </button>
        </div>

        {/* Manual Emergency Order Dispatch */}
        <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-3">
          <div className="text-xs font-semibold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
            <PlusCircle className="w-4 h-4" />
            Create Priority Relief Order
          </div>

          <div className="space-y-2 text-xs">
            <label className="block">
              <span className="text-slate-400 text-[11px]">Destination Relief Hub</span>
              <select
                value={hubId}
                onChange={(e) => setHubId(e.target.value)}
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              >
                {state.hubs.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.priority})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-slate-400 text-[11px]">Supply Class</span>
                <select
                  value={supply}
                  onChange={(e) => setSupply(e.target.value as SupplyType)}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  {(Object.keys(SUPPLY_META) as SupplyType[]).map((s) => (
                    <option key={s} value={s}>
                      {SUPPLY_META[s].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-400 text-[11px]">Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
                >
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MODERATE">MODERATE</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-slate-400 text-[11px]">Quantity ({SUPPLY_META[supply].unit})</span>
              <input
                type="number"
                min={5}
                max={200}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              />
            </label>

            <button
              onClick={() => onCreateOrder({ hubId, supply, quantity, priority })}
              className="w-full py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs cursor-pointer transition"
            >
              Submit to Swarm Orchestrator
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SITREP & Analytics Tab
  const maxAgentAction = Math.max(
    1,
    ...Object.values(state.metrics.agentActionsCount)
  );
  const telemetry = state.telemetry;

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4">
      {/* Telemetry Sparkline Chart */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            Fulfillment & Road Blockage Trend
          </span>
          <span className="text-[10px] text-slate-400">Last {telemetry.length} samples</span>
        </div>

        <svg viewBox="0 0 320 90" className="w-full h-24 bg-slate-950/70 rounded-lg border border-slate-800/80">
          <line x1="0" y1="45" x2="320" y2="45" stroke="#1e293b" strokeDasharray="3 3" />
          {telemetry.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2"
                points={telemetry
                  .map((p, i) => {
                    const x = (i / Math.max(1, telemetry.length - 1)) * 310 + 5;
                    const y = 82 - (p.fulfillmentPct / 100) * 72;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.5"
                strokeDasharray="4 2"
                points={telemetry
                  .map((p, i) => {
                    const x = (i / Math.max(1, telemetry.length - 1)) * 310 + 5;
                    const y = 82 - (p.blockedRoadsPct / 100) * 72;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />
            </>
          )}
        </svg>
        <div className="flex items-center gap-4 text-[10px] text-slate-400">
          <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-cyan-400 inline-block" /> Fulfillment % ({state.metrics.fulfillmentRatePct}%)</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-rose-500 inline-block" /> Blocked Corridors %</span>
        </div>
      </div>

      {/* Agent Collaboration Activity */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="text-xs font-semibold text-slate-200">Swarm Agent Activity Distribution</div>
        {(Object.keys(state.metrics.agentActionsCount) as AgentId[]).map((ag) => {
          const count = state.metrics.agentActionsCount[ag];
          const pct = Math.round((count / maxAgentAction) * 100);
          return (
            <div key={ag} className="space-y-0.5 text-[11px]">
              <div className="flex justify-between text-slate-300">
                <span className="font-mono">{ag}</span>
                <span className="text-slate-400">{count} decisions</span>
              </div>
              <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-teal-400 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* AI Commander Executive SITREP */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-cyan-500/30 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            AI Commander SITREP
          </span>
          <button
            onClick={() => setShowKeyInput((v) => !v)}
            className="text-[10px] text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
          >
            <KeyRound className="w-3 h-3" />
            {geminiKey ? 'Custom AI Key Set' : 'Optional AI Key'}
          </button>
        </div>

        {showKeyInput && (
          <input
            type="password"
            placeholder="Optional AI API key (session only)"
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200"
          />
        )}

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Ask commander (e.g. 'Which hospital is at risk?')"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
          />
          <button
            onClick={handleGenerateBriefing}
            disabled={loadingBriefing}
            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            {loadingBriefing ? 'Analyzing...' : 'Briefing'}
          </button>
        </div>

        {briefing && (
          <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-cyan-200">{briefing.headline}</span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                {briefing.mode === 'GEMINI_AI' ? 'CORE AI' : 'SWARM ENGINE'} • {briefing.generatedAt}
              </span>
            </div>
            <p className="text-slate-300 text-[11px] leading-relaxed">{briefing.summary}</p>
            {briefing.risks.length > 0 && (
              <div>
                <div className="text-[10px] font-semibold text-rose-300 uppercase">Key Risks</div>
                <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                  {briefing.risks.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {briefing.recommendations.length > 0 && (
              <div>
                <div className="text-[10px] font-semibold text-emerald-300 uppercase">Swarm Actions</div>
                <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                  {briefing.recommendations.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
