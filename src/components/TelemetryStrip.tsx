import React from 'react';
import { SimulationState } from '@shared/types';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Route,
  Truck,
  Users,
} from 'lucide-react';

interface TelemetryStripProps {
  state: SimulationState;
  onSyncLiveWeather: () => void;
}

/**
 * Displays live KPI cards, real-time atmospheric/satellite telemetry button,
 * an accessible aria-live swarm feed ticker, and mission objective badges.
 */
export const TelemetryStrip: React.FC<TelemetryStripProps> = ({ state, onSyncLiveWeather }) => {
  const { metrics, liveWeather } = state;

  return (
    <>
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
          onClick={onSyncLiveWeather}
          aria-label="Sync live satellite and meteorological telemetry"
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

      <div className="shrink-0 bg-slate-950/90 border-b border-slate-800/80 px-3 lg:px-4 py-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div
          role="status"
          aria-live="polite"
          aria-label="Latest emergency dispatch update"
          className="flex items-center gap-2 min-w-0 flex-1"
        >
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
    </>
  );
};
