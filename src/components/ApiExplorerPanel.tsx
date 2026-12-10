import React, { useEffect, useState } from 'react';
import { SimulationState } from '@shared/types';
import { useAuth } from '../context/AuthContext';
import {
  Activity,
  Download,
  Globe,
  Radio,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { NavicIndiaGovCard } from './NavicIndiaGovCard';
import { FederationStatusCard } from './FederationStatusCard';
import { DeveloperApiTester } from './DeveloperApiTester';
import { triggerBlobDownload, type ResiliencePayload } from './apiSamples';

interface ApiExplorerPanelProps {
  state: SimulationState;
  onSyncLiveWeather: () => Promise<void>;
}

/** Interactive developer API & integration diagnostics panel for telemetry, NavIC, and chaos webhooks. */
export const ApiExplorerPanel: React.FC<ApiExplorerPanelProps> = ({
  state,
  onSyncLiveWeather,
}) => {
  const { apiFetch } = useAuth();
  const [syncingWx, setSyncingWx] = useState(false);
  const [resilience, setResilience] = useState<ResiliencePayload | null>(null);
  const [syncingIndiaGov, setSyncingIndiaGov] = useState(false);

  const refreshResilience = async () => {
    try {
      const r = await apiFetch('/api/v1/system/resilience');
      if (r.ok) setResilience((await r.json()) as ResiliencePayload);
    } catch {
      // ignore background status polling failure
    }
  };

  useEffect(() => {
    let active = true;
    void apiFetch('/api/v1/system/resilience')
      .then(async (r) => {
        if (r.ok && active) {
          setResilience((await r.json()) as ResiliencePayload);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiFetch, state.tick]);

  const handleSync = async () => {
    setSyncingWx(true);
    try {
      await onSyncLiveWeather();
      await refreshResilience();
    } finally {
      setSyncingWx(false);
    }
  };

  const handleSyncIndiaGov = async () => {
    setSyncingIndiaGov(true);
    try {
      await apiFetch('/api/v1/india-gov/sync', { method: 'POST' });
      await refreshResilience();
    } finally {
      setSyncingIndiaGov(false);
    }
  };

  const handleAuthenticatedDownload = async (apiPath: string, filename: string) => {
    const res = await apiFetch(apiPath);
    if (!res.ok) return;
    triggerBlobDownload(await res.blob(), filename);
  };

  const handleDownloadSitrep = () => {
    const report = {
      exportedAt: new Date().toISOString(),
      scenario: state.scenarioName,
      simTime: state.simTimeLabel,
      liveWeather: state.liveWeather,
      metrics: state.metrics,
      orders: state.orders,
      recentSwarmComms: state.messages.slice(0, 25),
    };
    triggerBlobDownload(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
      `pathweave-${state.scenarioId}-${state.simTimeLabel.replace(':', '')}.json`
    );
  };

  const handleDownloadMarkdown = () => {
    const m = state.metrics;
    const lines = [
      `# PathWeave Situation Report (${state.simTimeLabel})`,
      `**Theater:** ${state.scenarioName} (${state.geoAnchor.regionLabel})`,
      `**Weather (${state.liveWeather.source}):** ${state.liveWeather.weatherLabel}, ${state.liveWeather.temperatureC}°C, Wind ${state.liveWeather.windSpeedKmh} km/h`,
      '',
      '## Key Operational Metrics',
      `- **Supply Fulfillment:** ${m.fulfillmentRatePct}% (${m.totalUnitsDelivered}/${m.totalUnitsNeeded} units)`,
      `- **Population Served:** ${m.populationServed.toLocaleString()} / ${m.totalPopulation.toLocaleString()}`,
      `- **Route Integrity:** ${m.safeRouteIntegrityPct}% (${m.blockedEdges} severed corridors)`,
      `- **Dynamic Reroutes Executed:** ${m.reroutesExecuted}`,
      '',
      '## Relief Hub Status',
      ...state.hubs.map((h) => {
        const rem = Object.values(h.needs).reduce((a, b) => a + b, 0);
        return `- **${h.name}** [${h.priority}]: ${rem} units remaining (${h.depletionHoursLeft}h reserve)`;
      }),
      '',
      '## Recent Swarm Decisions',
      ...state.messages
        .slice(0, 10)
        .map((msg) => `- [${msg.timestamp}] **${msg.from} → ${msg.to}**: ${msg.title} — ${msg.detail}`),
    ];
    triggerBlobDownload(
      new Blob([lines.join('\n')], { type: 'text/markdown' }),
      `pathweave-sitrep-${state.scenarioId}.md`
    );
  };

  const wx = state.liveWeather;

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3">
      {/* Circuit Breakers & Production System Health */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Resilience & Circuit Breakers
          </span>
          {resilience && (
            <span className="text-[10px] font-mono text-slate-400">
              {resilience.uptimeSeconds}s up • {resilience.memoryMb}MB • {resilience.sseSubscribers} SSE
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          {(resilience?.breakers ?? []).map((b) => (
            <div key={b.name} className="p-2 rounded-lg bg-slate-950/90 border border-slate-800">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono font-semibold text-slate-200 truncate">
                  {b.name === 'open-meteo-api'
                    ? 'WEATHER TELEMETRY'
                    : b.name === 'satellite-telemetry-api'
                      ? 'SATELLITE UPLINK'
                      : b.name === 'india-gov-sachet'
                        ? 'INDIA GOV SACHET'
                        : b.name === 'google-routes-api'
                          ? 'GOOGLE ROUTES'
                          : b.name === 'gemini-2.5-flash'
                            ? 'CORE AI ENGINE'
                            : b.name === 'osrm-routing-api' || b.name === 'osrm-routing'
                              ? 'ROAD GEOMETRY'
                              : b.name}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                    b.state === 'CLOSED'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : b.state === 'HALF_OPEN'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {b.state}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                ok:{b.successCount} err:{b.failureCount}
                {typeof b.lastLatencyMs === 'number' ? ` • ${b.lastLatencyMs}ms` : ''}
              </div>
            </div>
          ))}
        </div>

        {/* Export Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            onClick={handleDownloadMarkdown}
            className="px-2 py-1 rounded bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-500/35 text-[10px] text-cyan-200 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            SITREP .md
          </button>
          <button
            type="button"
            onClick={() => void handleAuthenticatedDownload('/api/v1/export/orders.csv', 'pathweave-orders.csv')}
            className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-[10px] text-emerald-200 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            Orders .csv
          </button>
          <button
            onClick={handleDownloadSitrep}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => void handleAuthenticatedDownload('/api/v1/postman.json', 'pathweave-postman-v2.1.json')}
            className="px-2 py-1 rounded bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/35 text-[10px] text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            <Activity className="w-3 h-3" />
            Postman v2.1
          </button>
        </div>
      </div>

      {/* Live Atmospheric & Orbital Satellite Connectivity Card */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-200">
            <Satellite className="w-4 h-4 text-sky-400" />
            Live Satellite &amp; Atmospheric Uplink
          </div>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex items-center gap-1 ${
              state.satelliteTelemetry?.uplinkStatus === 'CONNECTED' || wx.source === 'OPEN_METEO_API'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            <Radio className="w-2.5 h-2.5" />
            {state.satelliteTelemetry?.uplinkStatus === 'CONNECTED'
              ? 'LIVE UPLINK'
              : wx.source === 'OPEN_METEO_API'
                ? 'WEATHER LIVE'
                : 'MODEL STANDBY'}
          </span>
        </div>

        <div className="text-[11px] text-slate-300">
          {wx.regionLabel} ({wx.lat}°N, {wx.lng}°E) • <span className="text-sky-300">{wx.weatherLabel}</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
          <div className="bg-slate-950 rounded p-1.5">
            <div className="text-[9px] text-slate-400">TEMP / CLOUD</div>
            <div className="font-mono font-bold text-slate-100">
              {wx.temperatureC}°C • {state.satelliteTelemetry?.cloudCoverPct ?? wx.cloudCoverPct ?? 45}%
            </div>
          </div>
          <div className="bg-slate-950 rounded p-1.5">
            <div className="text-[9px] text-slate-400">WIND</div>
            <div className="font-mono font-bold text-slate-100">{wx.windSpeedKmh}km/h</div>
          </div>
          <div className="bg-slate-950 rounded p-1.5">
            <div className="text-[9px] text-slate-400">UAV VIS</div>
            <div className="font-mono font-bold text-amber-300">
              {state.satelliteTelemetry?.uavVisibilityKm ?? 8.5} km
            </div>
          </div>
          <div className="bg-slate-950 rounded p-1.5">
            <div className="text-[9px] text-slate-400">GLOBAL / SEISMIC</div>
            <div className="font-mono font-bold text-cyan-300">
              {state.satelliteTelemetry?.activeGlobalEvents ?? 0} / {state.satelliteTelemetry?.nearbySeismicCount ?? 0}
            </div>
          </div>
        </div>

        {(state.satelliteTelemetry?.events ?? []).length > 0 && (
          <div className="p-2 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1 max-h-28 overflow-y-auto">
            <div className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
              Live Orbital &amp; Seismic Events
            </div>
            {state.satelliteTelemetry!.events.slice(0, 4).map((ev) => (
              <div key={ev.id} className="text-[10px] text-slate-300 flex items-center justify-between gap-2">
                <span className="truncate">{ev.title}</span>
                <span className="font-mono text-slate-400 shrink-0">{ev.distanceKm} km</span>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={handleSync}
          disabled={syncingWx}
          className="w-full py-1.5 rounded-lg bg-sky-600/80 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${syncingWx ? 'animate-spin' : ''}`} />
          {syncingWx ? 'Syncing Orbital & Weather Feeds...' : 'Sync Live Satellite & Weather Telemetry'}
        </button>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div className="font-semibold text-slate-200">Satellite + Geo Grid</div>
              <div className="text-[10px] text-slate-400">Imagery &amp; Radar Projection</div>
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
            <div>
              <div className="font-semibold text-slate-200">Core AI + Swarm</div>
              <div className="text-[10px] text-slate-400">Auto-Synced 60s Loop</div>
            </div>
          </div>
        </div>
      </div>

      {/* NavIC (IRNSS), Google Maps & Indian Govt Disaster Feeds (Bhuvan + NDMA SACHET) */}
      <NavicIndiaGovCard
        state={state}
        syncingIndiaGov={syncingIndiaGov}
        onSyncIndiaGov={handleSyncIndiaGov}
      />

      <FederationStatusCard />

      <DeveloperApiTester />
    </div>
  );
};
