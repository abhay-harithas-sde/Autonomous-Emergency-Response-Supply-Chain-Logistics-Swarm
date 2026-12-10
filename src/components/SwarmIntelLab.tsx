import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  AgentId,
  PriorityLevel,
  SimulationState,
  SUPPLY_META,
  SupplyType,
} from '@shared/types';
import {
  CloudRain,
  Compass,
  Download,
  ExternalLink,
  GitBranch,
  Grid3X3,
  Network,
  Plane,
  ShieldAlert,
  Truck,
} from 'lucide-react';

interface RouteMetrics {
  reachable: boolean;
  nodeIds: string[];
  edgeIds: string[];
  totalDistanceKm: number;
  etaMinutes: number;
  safetyScore: number;
  cautionCount: number;
}

interface RouteAnalysisResult {
  vehicleCallsign: string;
  vehicleType: string;
  fromNodeId: string;
  toNodeId: string;
  safeRoute: RouteMetrics;
  directRoute: RouteMetrics;
  uavRoute: RouteMetrics;
  blockedOnDirect: string[];
}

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

interface OsrmGeometryInfo {
  source: 'OSRM_API' | 'EUCLIDEAN_FALLBACK';
  routeProvider?: 'GOOGLE_ROUTES_API' | 'OSRM_API' | 'EUCLIDEAN_FALLBACK';
  distanceKm: number;
  durationMin: number;
  coordinates: [number, number][];
  googleMapsDirUrl?: string;
}

export const SwarmIntelLab: React.FC<SwarmIntelLabProps> = ({ state, onQuickDispatch }) => {
  const { apiFetch } = useAuth();
  const [fromNode, setFromNode] = useState(state.depots[0]?.nodeId ?? 'N-D1');
  const [toNode, setToNode] = useState(state.hubs[0]?.nodeId ?? 'N-H1');
  const [vehicleId, setVehicleId] = useState(state.vehicles[0]?.id ?? 'VEH-1');
  const [routeResult, setRouteResult] = useState<RouteAnalysisResult | null>(null);
  const [osrmInfo, setOsrmInfo] = useState<OsrmGeometryInfo | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);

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

  const runRouteCompare = async () => {
    setLoadingRoute(true);
    try {
      const [res, geomRes] = await Promise.all([
        apiFetch(
          `/api/v1/routes/analyze?from=${encodeURIComponent(fromNode)}&to=${encodeURIComponent(
            toNode
          )}&vehicleId=${encodeURIComponent(vehicleId)}`
        ),
        apiFetch(
          `/api/v1/routes/geometry?from=${encodeURIComponent(fromNode)}&to=${encodeURIComponent(
            toNode
          )}`
        ),
      ]);
      if (res.ok) {
        setRouteResult((await res.json()) as RouteAnalysisResult);
      }
      if (geomRes.ok) {
        setOsrmInfo((await geomRes.json()) as OsrmGeometryInfo);
      }
    } finally {
      setLoadingRoute(false);
    }
  };

  const handleDownloadGpx = async () => {
    const res = await apiFetch(
      `/api/v1/routes/export.gpx?from=${encodeURIComponent(fromNode)}&to=${encodeURIComponent(
        toNode
      )}`
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pathweave-navic-${fromNode}-${toNode}.gpx`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2.5">
        <div className="text-xs font-semibold text-violet-300 uppercase tracking-wider flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5" />
          A* Route What-If Analyzer
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <select
            aria-label="Select origin supply depot"
            value={fromNode}
            onChange={(e) => setFromNode(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-1.5 py-1 text-slate-100"
          >
            {state.depots.map((d) => (
              <option key={d.id} value={d.nodeId}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Select destination relief hub"
            value={toNode}
            onChange={(e) => setToNode(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-1.5 py-1 text-slate-100"
          >
            {state.hubs.map((h) => (
              <option key={h.id} value={h.nodeId}>
                {h.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Select fleet vehicle for route analysis"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-1.5 py-1 text-slate-100"
          >
            {state.vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.callsign}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={runRouteCompare}
          disabled={loadingRoute}
          className="w-full py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5" />
          {loadingRoute ? 'Computing A* Paths...' : 'Compare Safe Detour vs Direct & UAV'}
        </button>

        {routeResult && (
          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <div className="p-2 rounded-lg bg-slate-950 border border-cyan-500/40 space-y-1">
              <div className="font-bold text-cyan-300 flex items-center gap-1">
                <Truck className="w-3 h-3" /> Safe A*
              </div>
              {routeResult.safeRoute.reachable ? (
                <>
                  <div className="text-slate-100 font-mono">
                    {routeResult.safeRoute.etaMinutes}m • {routeResult.safeRoute.totalDistanceKm}km
                  </div>
                  <div className="text-emerald-300">
                    Safety {routeResult.safeRoute.safetyScore}%
                  </div>
                  <div className="text-slate-400 truncate">
                    {routeResult.safeRoute.nodeIds.join('→')}
                  </div>
                </>
              ) : (
                <div className="text-rose-400">Ground Blocked</div>
              )}
            </div>

            <div className="p-2 rounded-lg bg-slate-950 border border-rose-500/30 space-y-1">
              <div className="font-bold text-rose-300 flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" /> Unchecked
              </div>
              <div className="text-slate-100 font-mono">
                {routeResult.directRoute.etaMinutes}m • {routeResult.directRoute.totalDistanceKm}km
              </div>
              <div className="text-rose-300">
                {routeResult.blockedOnDirect.length} hazard(s)
              </div>
              <div className="text-slate-400 truncate">
                {routeResult.blockedOnDirect[0] ?? 'Clear'}
              </div>
            </div>

            <div className="p-2 rounded-lg bg-slate-950 border border-sky-500/35 space-y-1">
              <div className="font-bold text-sky-300 flex items-center gap-1">
                <Plane className="w-3 h-3" /> UAV Air
              </div>
              {routeResult.uavRoute.reachable ? (
                <>
                  <div className="text-slate-100 font-mono">
                    {routeResult.uavRoute.etaMinutes}m • {routeResult.uavRoute.totalDistanceKm}km
                  </div>
                  <div className="text-sky-300">
                    Safety {routeResult.uavRoute.safetyScore}%
                  </div>
                  <div className="text-slate-400 truncate">
                    {routeResult.uavRoute.nodeIds.join('→')}
                  </div>
                </>
              ) : (
                <div className="text-slate-500">No Air Corridor</div>
              )}
            </div>
          </div>
        )}

        {osrmInfo && (
          <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-2 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 font-mono">
                Road Geo Corridor: {osrmInfo.distanceKm}km • {osrmInfo.durationMin}m (
                {osrmInfo.coordinates.length} GPS vertices)
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-bold ${
                  osrmInfo.routeProvider === 'GOOGLE_ROUTES_API' || osrmInfo.source === 'OSRM_API'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {osrmInfo.routeProvider === 'GOOGLE_ROUTES_API'
                  ? 'GOOGLE ROUTES'
                  : osrmInfo.source === 'OSRM_API'
                    ? 'LIVE ROAD NET'
                    : 'GEO FALLBACK'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {osrmInfo.googleMapsDirUrl && (
                <a
                  href={osrmInfo.googleMapsDirUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 font-semibold flex items-center gap-1"
                >
                  Open Turn-by-Turn in Google Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleDownloadGpx()}
                className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Export NavIC GPX
              </button>
            </div>
          </div>
        )}
      </div>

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
