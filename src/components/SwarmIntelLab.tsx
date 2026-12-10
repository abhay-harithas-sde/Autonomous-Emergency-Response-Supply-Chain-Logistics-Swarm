import React, { useMemo } from 'react';
import {
  AgentId,
  PriorityLevel,
  SimulationState,
  SUPPLY_META,
  SupplyType,
} from '@shared/types';
import { CloudRain, Grid3X3, Network } from 'lucide-react';
import { RouteWhatIfCard } from './RouteWhatIfCard';

interface SwarmIntelLabProps {
  state: SimulationState;
  onQuickDispatch: (hubId: string, supply: SupplyType, quantity: number, priority: PriorityLevel) => void;
}

const AGENT_COORDS: Record<AgentId, { x: number; y: number; short: string; color: string }> = {
  'ORCHESTRATOR-CMD': { x: 160, y: 26, short: 'CMD', color: '#22d3ee' },
  'SENTINEL-WX': { x: 46, y: 78, short: 'WX', color: '#38bdf8' },
  'BROKER-INV': { x: 274, y: 78, short: 'INV', color: '#34d399' },
  'PATHFINDER-NAV': { x: 82, y: 150, short: 'NAV', color: '#a78bfa' },
  'DISPATCH-FLT': { x: 238, y: 150, short: 'FLT', color: '#fbbf24' },
};

/**
 * Renders the multi-agent coordination topology, supply-demand matrix,
 * A* route what-if analyzer, and 24-hour storm forecast.
 */
export const SwarmIntelLab: React.FC<SwarmIntelLabProps> = ({ state, onQuickDispatch }) => {
  const commLinks = useMemo(() => {
    const counts = new Map<string, { from: AgentId; to: AgentId; count: number; latest: boolean }>();
    const recent = state.messages.slice(0, 20);
    recent.forEach((m, idx) => {
      if (m.from === 'OPERATOR' || m.to === 'ALL') return;
      const key = `${m.from}->${m.to}`;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { from: m.from, to: m.to, count: 1, latest: idx < 3 });
      }
    });
    return Array.from(counts.values());
  }, [state.messages]);

  const supplies: SupplyType[] = [
    'COLD_CHAIN_MEDS',
    'MEDICAL_KITS',
    'CLEAN_WATER',
    'MRE_RATIONS',
    'GENERATORS',
    'SHELTER_TARPS',
  ];

  const hourly = state.liveWeather.hourlyForecast ?? [];

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4">
      {/* 1. 5-Agent Collaboration Mesh */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
            <Network className="w-3.5 h-3.5" />
            Live Swarm Collaboration Mesh
          </span>
          <span className="text-[10px] text-slate-400">Recent 20 handoffs</span>
        </div>

        <svg viewBox="0 0 320 180" className="w-full h-40 bg-slate-950/85 rounded-lg border border-slate-800/80">
          {/* Base mesh ring */}
          {commLinks.map((lnk) => {
            const p1 = AGENT_COORDS[lnk.from];
            const p2 = AGENT_COORDS[lnk.to];
            if (!p1 || !p2) return null;
            return (
              <line
                key={`${lnk.from}-${lnk.to}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={lnk.latest ? '#22d3ee' : '#334155'}
                strokeWidth={Math.min(4, 1 + lnk.count * 0.6)}
                strokeOpacity={lnk.latest ? 0.9 : 0.5}
                strokeDasharray={lnk.latest ? '5 3' : undefined}
              />
            );
          })}

          {(Object.keys(AGENT_COORDS) as AgentId[]).map((ag) => {
            const pos = AGENT_COORDS[ag];
            const ops = state.metrics.agentActionsCount[ag] ?? 0;
            return (
              <g key={ag} transform={`translate(${pos.x}, ${pos.y})`}>
                <circle
                  r="17"
                  fill="#0f172a"
                  stroke={pos.color}
                  strokeWidth="2"
                />
                <text
                  y="3"
                  textAnchor="middle"
                  fill={pos.color}
                  fontSize="9"
                  fontWeight="700"
                >
                  {pos.short}
                </text>
                <text
                  y="27"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="8"
                  fontWeight="600"
                >
                  {ops} ops
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* 2. Supply Deficit Heatmap Matrix */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
            <Grid3X3 className="w-3.5 h-3.5" />
            Hub × Supply Deficit Matrix
          </span>
          <span className="text-[10px] text-slate-400">Click deficit to dispatch</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[10px] border-collapse">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="text-left py-1 pr-2 font-medium">Hub</th>
                {supplies.map((s) => (
                  <th key={s} className="text-center py-1 px-1 font-mono">
                    {SUPPLY_META[s].short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.hubs.map((hub) => (
                <tr key={hub.id} className="border-b border-slate-800/50">
                  <td className="py-1.5 pr-2 text-slate-200 font-medium truncate max-w-[105px]" title={hub.name}>
                    {hub.name}
                  </td>
                  {supplies.map((s) => {
                    const need = hub.needs[s];
                    const del = hub.delivered[s];
                    const cls =
                      need === 0 && del === 0
                        ? 'bg-slate-950/60 text-slate-600'
                        : need === 0
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : need > 80
                            ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40 cursor-pointer'
                            : 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/35 cursor-pointer';

                    return (
                      <td key={s} className="p-0.5 text-center">
                        <button
                          type="button"
                          disabled={need === 0}
                          onClick={() =>
                            need > 0 &&
                            onQuickDispatch(hub.id, s, Math.min(40, need), hub.priority)
                          }
                          title={
                            need > 0
                              ? `Click to dispatch ${Math.min(40, need)} ${SUPPLY_META[s].unit} to ${hub.name}`
                              : del > 0
                                ? `Delivered ${del}`
                                : 'Not needed'
                          }
                          className={`w-full py-1 rounded font-mono font-semibold ${cls}`}
                        >
                          {need > 0 ? `-${need}` : del > 0 ? '✓' : '·'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Interactive A* Route What-If Lab */}
      <RouteWhatIfCard state={state} />

      {/* 4. 24h Storm Trajectory Forecast */}
      {hourly.length > 0 && (
        <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-300 uppercase tracking-wider flex items-center gap-1.5">
              <CloudRain className="w-3.5 h-3.5" />
              Storm Trajectory Forecast ({state.liveWeather.source === 'OPEN_METEO_API' ? 'Live Feed' : 'Model'})
            </span>
          </div>
          <div className="grid grid-cols-8 gap-1 items-end h-20 pt-2">
            {hourly.map((pt, i) => {
              const barH = Math.min(100, Math.max(12, Math.round((pt.windKmh / 120) * 100)));
              return (
                <div key={i} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="text-[8px] text-sky-300 font-mono">{pt.windKmh}</div>
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-sky-600 to-cyan-400"
                    style={{ height: `${barH}%` }}
                    title={`${pt.timeLabel}: ${pt.windKmh} km/h wind, ${pt.precipMm} mm precip`}
                  />
                  <div className="text-[8px] text-slate-400 font-mono">{pt.timeLabel}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
