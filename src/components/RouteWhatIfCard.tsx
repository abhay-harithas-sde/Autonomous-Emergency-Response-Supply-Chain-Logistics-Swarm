import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { SimulationState } from '@shared/types';
import { triggerBlobDownload } from './apiSamples';
import {
  Compass,
  Download,
  ExternalLink,
  GitBranch,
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

interface OsrmGeometryInfo {
  source: 'OSRM_API' | 'EUCLIDEAN_FALLBACK';
  routeProvider?: 'GOOGLE_ROUTES_API' | 'OSRM_API' | 'EUCLIDEAN_FALLBACK';
  distanceKm: number;
  durationMin: number;
  coordinates: [number, number][];
  googleMapsDirUrl?: string;
}

interface RouteWhatIfCardProps {
  state: SimulationState;
}

/** Interactive A* detour analyzer comparing safe routes, unchecked shortcuts, UAV airlifts, and GPX exports. */
export const RouteWhatIfCard: React.FC<RouteWhatIfCardProps> = ({ state }) => {
  const { apiFetch } = useAuth();
  const [fromNode, setFromNode] = useState(state.depots[0]?.nodeId ?? 'N-D1');
  const [toNode, setToNode] = useState(state.hubs[0]?.nodeId ?? 'N-H1');
  const [vehicleId, setVehicleId] = useState(state.vehicles[0]?.id ?? 'VEH-1');
  const [routeResult, setRouteResult] = useState<RouteAnalysisResult | null>(null);
  const [osrmInfo, setOsrmInfo] = useState<OsrmGeometryInfo | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);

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
      if (res.ok) setRouteResult((await res.json()) as RouteAnalysisResult);
      if (geomRes.ok) setOsrmInfo((await geomRes.json()) as OsrmGeometryInfo);
    } finally {
      setLoadingRoute(false);
    }
  };

  const handleDownloadGpx = async () => {
    const res = await apiFetch(
      `/api/v1/routes/export.gpx?from=${encodeURIComponent(fromNode)}&to=${encodeURIComponent(toNode)}`
    );
    if (!res.ok) return;
    triggerBlobDownload(await res.blob(), `pathweave-navic-${fromNode}-${toNode}.gpx`);
  };

  return (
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
                <div className="text-emerald-300">Safety {routeResult.safeRoute.safetyScore}%</div>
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
            <div className="text-rose-300">{routeResult.blockedOnDirect.length} hazard(s)</div>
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
                <div className="text-sky-300">Safety {routeResult.uavRoute.safetyScore}%</div>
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
  );
};
