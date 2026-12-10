import React, { useEffect, useState } from 'react';
import { SimulationState } from '@shared/types';
import { useAuth } from '../context/AuthContext';
import {
  Activity,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Landmark,
  Navigation2,
  Play,
  Radio,
  RefreshCw,
  Satellite,
  Server,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';

interface ApiExplorerPanelProps {
  state: SimulationState;
  onSyncLiveWeather: () => Promise<void>;
}

interface BreakerStatus {
  name: string;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  failureCount: number;
  successCount: number;
  lastLatencyMs?: number;
}

interface ResiliencePayload {
  uptimeSeconds: number;
  sseSubscribers: number;
  memoryMb: number;
  breakers: BreakerStatus[];
}

const ENDPOINTS = [
  { method: 'GET', path: '/api/v1/health', desc: 'System heartbeat & weather sync status' },
  { method: 'GET', path: '/api/v1/system/resilience', desc: 'Circuit breakers, memory & SSE telemetry' },
  { method: 'GET', path: '/api/v1/weather/live', desc: 'Query live meteorological feed for theater coords' },
  { method: 'POST', path: '/api/v1/weather/sync', desc: 'Sync live atmospheric readings into SENTINEL-WX' },
  { method: 'GET', path: '/api/v1/satellite/live', desc: 'Query orbital satellite, seismic & precipitation radar feeds' },
  { method: 'POST', path: '/api/v1/satellite/sync', desc: 'Sync live satellite + atmospheric feeds into simulation' },
  { method: 'GET', path: '/api/v1/navigation/status', desc: 'Query NavIC constellation, Bhuvan WMS & Google Maps links' },
  { method: 'POST', path: '/api/v1/india-gov/sync', desc: 'Sync live NDMA SACHET India CAP alerts & Bhuvan overlays' },
  { method: 'GET', path: '/api/v1/orders', desc: 'List all triaged, active, and delivered orders' },
  { method: 'GET', path: '/api/v1/vehicles', desc: 'Live fleet GPS positions & cargo manifests' },
  { method: 'GET', path: '/api/v1/audit', desc: 'Structured swarm & operator audit trail' },
  { method: 'GET', path: '/api/v1/openapi.json', desc: 'OpenAPI 3.0.3 schema specification' },
] as const;

export const ApiExplorerPanel: React.FC<ApiExplorerPanelProps> = ({
  state,
  onSyncLiveWeather,
}) => {
  const { apiFetch } = useAuth();
  const [syncingWx, setSyncingWx] = useState(false);
  const [selectedEndpoint, setSelectedEndpoint] = useState(0);
  const [apiResponse, setApiResponse] = useState<string>('');
  const [apiMeta, setApiMeta] = useState<{ status: number; ms: number } | null>(null);
  const [runningApi, setRunningApi] = useState(false);
  const [snippetLang, setSnippetLang] = useState<'CURL' | 'TS' | 'PY'>('CURL');
  const [resilience, setResilience] = useState<ResiliencePayload | null>(null);
  const [copied, setCopied] = useState(false);
  const [syncingIndiaGov, setSyncingIndiaGov] = useState(false);

  const loadResilience = async () => {
    try {
      const r = await apiFetch('/api/v1/system/resilience');
      if (r.ok) setResilience((await r.json()) as ResiliencePayload);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadResilience();
  }, [state.tick]);

  const handleSync = async () => {
    setSyncingWx(true);
    try {
      await onSyncLiveWeather();
      await loadResilience();
    } finally {
      setSyncingWx(false);
    }
  };

  const handleSyncIndiaGov = async () => {
    setSyncingIndiaGov(true);
    try {
      await apiFetch('/api/v1/india-gov/sync', { method: 'POST' });
      await loadResilience();
    } finally {
      setSyncingIndiaGov(false);
    }
  };

  const runEndpoint = async () => {
    const ep = ENDPOINTS[selectedEndpoint];
    setRunningApi(true);
    const t0 = performance.now();
    try {
      const res = await apiFetch(ep.path, { method: ep.method });
      const data = await res.json();
      setApiMeta({ status: res.status, ms: Math.round(performance.now() - t0) });
      setApiResponse(JSON.stringify(data, null, 2));
    } catch (err) {
      setApiMeta({ status: 0, ms: Math.round(performance.now() - t0) });
      setApiResponse(String(err));
    } finally {
      setRunningApi(false);
    }
  };

  const handleAuthenticatedDownload = async (apiPath: string, filename: string) => {
    const res = await apiFetch(apiPath);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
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
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pathweave-${state.scenarioId}-${state.simTimeLabel.replace(':', '')}.json`;
    a.click();
    URL.revokeObjectURL(url);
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
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pathweave-sitrep-${state.scenarioId}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ep = ENDPOINTS[selectedEndpoint];
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001';
  const codeSnippet =
    snippetLang === 'CURL'
      ? `curl -X ${ep.method} "${origin}${ep.path}" -H "Accept: application/json" -H "Authorization: Bearer <TOKEN>"`
      : snippetLang === 'TS'
        ? `const res = await fetch("${origin}${ep.path}", {\n  method: "${ep.method}",\n  headers: { Authorization: "Bearer <TOKEN>" },\n});\nconst data = await res.json();\nconsole.log(data);`
        : `import requests\n\nres = requests.${ep.method.toLowerCase()}("${origin}${ep.path}", headers={"Authorization": "Bearer <TOKEN>"}, timeout=5)\nprint(res.json())`;

  const copySnippet = () => {
    void navigator.clipboard?.writeText(codeSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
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
                  <span className="truncate">{al.disasterType} • {al.areaDescription}</span>
                  <span className="text-amber-300 shrink-0">{al.severity}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleSyncIndiaGov}
            disabled={syncingIndiaGov}
            className="py-1.5 px-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 disabled:opacity-50 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${syncingIndiaGov ? 'animate-spin' : ''}`} />
            {syncingIndiaGov ? 'Syncing...' : 'Sync NDMA SACHET'}
          </button>
          <a
            href={`https://www.google.com/maps/@?api=1&map_action=map&center=${state.geoAnchor.lat},${state.geoAnchor.lng}&zoom=${state.geoAnchor.zoom}&basemap=satellite`}
            target="_blank"
            rel="noreferrer"
            className="py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1"
          >
            <Navigation2 className="w-3 h-3 text-cyan-400" />
            Google Maps
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Interactive Developer API Portal & Multi-Language Samples */}
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" />
            API Docs & Live Explorer
          </span>
          <a
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noreferrer"
            className="text-[10px] text-cyan-300 hover:underline flex items-center gap-1"
          >
            <Code2 className="w-3 h-3" />
            OpenAPI 3.0.3
          </a>
        </div>

        <select
          value={selectedEndpoint}
          onChange={(e) => setSelectedEndpoint(Number(e.target.value))}
          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-100"
        >
          {ENDPOINTS.map((item, idx) => (
            <option key={item.path} value={idx}>
              {item.method} {item.path}
            </option>
          ))}
        </select>

        <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
          {ep.desc}
        </div>

        {/* Multi-Language Code Samples */}
        <div className="rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between px-2 py-1 bg-slate-900 border-b border-slate-800 text-[10px]">
            <div className="flex items-center gap-1">
              {(['CURL', 'TS', 'PY'] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => setSnippetLang(lang)}
                  className={`px-2 py-0.5 rounded font-mono cursor-pointer ${
                    snippetLang === lang
                      ? 'bg-cyan-500/20 text-cyan-200 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lang === 'CURL' ? 'cURL' : lang === 'TS' ? 'TypeScript' : 'Python'}
                </button>
              ))}
            </div>
            <button
              onClick={copySnippet}
              className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-2 text-[10px] font-mono text-sky-200 overflow-x-auto leading-relaxed">
            {codeSnippet}
          </pre>
        </div>

        <button
          onClick={runEndpoint}
          disabled={runningApi}
          className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Play className="w-3 h-3" />
          {runningApi ? 'Executing...' : 'Try-It-Out (Live Request)'}
        </button>

        {apiMeta && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span
                className={
                  apiMeta.status >= 200 && apiMeta.status < 300 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                HTTP {apiMeta.status}
              </span>
              <span className="text-slate-400">{apiMeta.ms} ms</span>
            </div>
            <pre className="max-h-48 overflow-auto p-2 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-mono text-cyan-200 leading-relaxed">
              {apiResponse}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
