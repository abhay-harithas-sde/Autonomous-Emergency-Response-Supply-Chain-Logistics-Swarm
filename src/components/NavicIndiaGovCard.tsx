import React, { useEffect, useState } from 'react';
import { ExternalLink, Landmark, Navigation2, RefreshCw } from 'lucide-react';
import { xyToLatLng } from '@shared/scenarios';
import { useAuth } from '../context/AuthContext';
import type { SimulationState } from '@shared/types';

interface NavicIndiaGovCardProps {
  state: SimulationState;
  syncingIndiaGov: boolean;
  onSyncIndiaGov: () => void;
}

/**
 * Displays NavIC (IRNSS) PNT satellite geometry, PDOP accuracy, live NDMA SACHET CAP
 * alerts, and direct Google Maps satellite theater launcher.
 */
export const NavicIndiaGovCard: React.FC<NavicIndiaGovCardProps> = ({
  state,
  syncingIndiaGov,
  onSyncIndiaGov,
}) => {
  const { apiFetch } = useAuth();
  const [routesConfigured, setRoutesConfigured] = useState(false);

  useEffect(() => {
    apiFetch('/api/v1/system/config-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg?.googleRoutesConfigured) {
          setRoutesConfigured(true);
        }
      })
      .catch(() => undefined);
  }, [apiFetch]);

  const hasGoogleKey =
    routesConfigured || Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim());
  const topHub = state.hubs[0];
  const primaryDepot = state.depots.find((d) => d.online) ?? state.depots[0];
  const topHubNode = topHub ? state.nodes.find((n) => n.id === topHub.nodeId) : undefined;
  const depotNode = primaryDepot
    ? state.nodes.find((n) => n.id === primaryDepot.nodeId)
    : undefined;
  const [dLat, dLng] = depotNode ? xyToLatLng(depotNode.x, depotNode.y, state.geoAnchor) : [0, 0];
  const [hLat, hLng] = topHubNode ? xyToLatLng(topHubNode.x, topHubNode.y, state.geoAnchor) : [0, 0];
  const dirUrl =
    depotNode && topHubNode
      ? `https://www.google.com/maps/dir/?api=1&origin=${dLat},${dLng}&destination=${hLat},${hLng}&travelmode=driving`
      : `https://www.google.com/maps/@?api=1&map_action=map&center=${state.geoAnchor.lat},${state.geoAnchor.lng}&zoom=${state.geoAnchor.zoom}&basemap=satellite`;

  return (
    <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
          <Landmark className="w-4 h-4 text-amber-400" />
          NavIC PNT, Google Maps &amp; India Govt
        </div>
        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300">
          {state.navicTelemetry?.coverageZone ?? 'PRIMARY_INDIA'}
        </span>
      </div>

      {state.navicTelemetry && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
            <div className="bg-slate-950 rounded p-1.5">
              <div className="text-[9px] text-slate-400">NavIC LOCK</div>
              <div className="font-mono font-bold text-cyan-300">
                {state.navicTelemetry.lockedCount}/{state.navicTelemetry.totalTracked} IRNSS
              </div>
            </div>
            <div className="bg-slate-950 rounded p-1.5">
              <div className="text-[9px] text-slate-400">PDOP</div>
              <div className="font-mono font-bold text-slate-100">
                {state.navicTelemetry.pdopEstimate}
              </div>
            </div>
            <div className="bg-slate-950 rounded p-1.5">
              <div className="text-[9px] text-slate-400">L5+S ACC</div>
              <div className="font-mono font-bold text-emerald-300">
                ±{state.navicTelemetry.nominalAccuracyMeters}m
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {state.navicTelemetry.satellites.map((sat) => (
              <span
                key={sat.prn}
                title={`${sat.orbitType} ${sat.longitudeDeg}°E | El ${sat.elevationDeg}° Az ${sat.azimuthDeg}° (${sat.band})`}
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                  sat.locked
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-500'
                }`}
              >
                {sat.prn} ({sat.elevationDeg}°)
              </span>
            ))}
          </div>
        </div>
      )}

      {(state.indiaGovTelemetry?.alerts ?? []).length > 0 && (
        <div className="p-2 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1 max-h-28 overflow-y-auto">
          <div className="flex items-center justify-between text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
            <span>NDMA SACHET Alerts</span>
            <span className="font-mono text-[9px] text-emerald-300">
              {state.indiaGovTelemetry!.sachetSource === 'NDMA_SACHET_LIVE' ? 'LIVE CAP' : 'STANDBY'}
            </span>
          </div>
          {state.indiaGovTelemetry!.alerts.slice(0, 3).map((al) => (
            <div key={al.identifier} className="text-[10px] text-slate-300 border-t border-slate-800/70 pt-1">
              <div className="font-semibold text-slate-200 flex items-center justify-between gap-1">
                <span className="truncate">
                  {al.disasterType} • {al.areaDescription}
                </span>
                <span className="text-amber-300 shrink-0">{al.severity}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={onSyncIndiaGov}
          disabled={syncingIndiaGov}
          className="py-1.5 px-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 disabled:opacity-50 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${syncingIndiaGov ? 'animate-spin' : ''}`} />
          {syncingIndiaGov ? 'Syncing...' : 'Sync NDMA SACHET'}
        </button>
        <a
          href={dirUrl}
          target="_blank"
          rel="noreferrer"
          title={hasGoogleKey ? 'Google Maps API Key Configured' : 'Open Google Maps Directions'}
          className="py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1"
        >
          <Navigation2 className="w-3 h-3 text-cyan-400" />
          Google {hasGoogleKey ? 'Routes+' : 'Maps'}
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
};
