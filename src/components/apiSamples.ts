export interface BreakerStatus {
  name: string;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  failureCount: number;
  successCount: number;
  lastLatencyMs?: number;
}

export interface ResiliencePayload {
  uptimeSeconds: number;
  sseSubscribers: number;
  memoryMb: number;
  breakers: BreakerStatus[];
}

export const ENDPOINTS = [
  { method: 'GET', path: '/api/v1/health', desc: 'System heartbeat & weather sync status' },
  { method: 'GET', path: '/api/v1/health/ready', desc: 'Readiness probe & circuit breaker quorum' },
  { method: 'GET', path: '/api/v1/storm-forecast', desc: '15-tick predictive storm corridor look-ahead' },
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
  { method: 'GET', path: '/api/v1/audit/verify', desc: 'Verify cryptographic SHA-256 audit hash chain' },
  { method: 'GET', path: '/api/v1/federation/handoffs', desc: 'Cross-theater mutual-aid transfer proposals' },
  { method: 'GET', path: '/api/v1/federation/webhook-preview', desc: 'Signed NDMA CAP civil-defense webhook payload' },
  { method: 'GET', path: '/api/v1/openapi.json', desc: 'OpenAPI 3.0.3 schema specification' },
] as const;

export type ApiEndpointEntry = (typeof ENDPOINTS)[number];

/** Formats an authenticated API request snippet for the interactive developer explorer. */
export function buildApiCodeSnippet(
  ep: ApiEndpointEntry,
  origin: string,
  lang: 'CURL' | 'TS' | 'PY'
): string {
  if (lang === 'CURL') {
    return `curl -X ${ep.method} "${origin}${ep.path}" -H "Accept: application/json" -H "Authorization: Bearer <TOKEN>"`;
  }
  if (lang === 'TS') {
    return `const res = await fetch("${origin}${ep.path}", {\n  method: "${ep.method}",\n  headers: { Authorization: "Bearer <TOKEN>" },\n});\nconst data = await res.json();\nconsole.log(data);`;
  }
  return `import requests\n\nres = requests.${ep.method.toLowerCase()}("${origin}${ep.path}", headers={"Authorization": "Bearer <TOKEN>"}, timeout=5)\nprint(res.json())`;
}

/** Triggers a safe client-side file download for Blob exports and revokes the object URL. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
