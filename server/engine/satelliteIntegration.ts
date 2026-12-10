import {
  GeoAnchor,
  LiveSatelliteTelemetry,
  LiveWeatherTelemetry,
  SatelliteHazardEvent,
} from '../../shared/types';
import { satelliteBreaker } from './resilience';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateVisibilityKm(cloudCoverPct: number, precipMm: number): number {
  const penalty = cloudCoverPct * 0.04 + precipMm * 0.14;
  return Number(Math.max(1.2, 16 - penalty).toFixed(1));
}

/** Builds deterministic fallback orbital/seismic telemetry when live feeds are unavailable or in tests. */
export function buildSyntheticSatelliteTelemetry(
  anchor: GeoAnchor,
  weather?: LiveWeatherTelemetry
): LiveSatelliteTelemetry {
  const cloudCoverPct = weather?.cloudCoverPct ?? 74;
  const precip = weather?.precipitationMm ?? 24;
  return {
    source: 'ORBITAL_MODEL',
    uplinkStatus: 'DEGRADED',
    passLabel: 'LEO-SAR Orbital Fallback Pass',
    activeGlobalEvents: 8,
    nearbySeismicCount: 1,
    maxSeismicMagnitude: 3.4,
    cloudCoverPct,
    uavVisibilityKm: estimateVisibilityKm(cloudCoverPct, precip),
    radarTilePath: null,
    events: [
      {
        id: 'ORB-SIM-1',
        title: `Convective Storm Cloud Deck over ${anchor.regionLabel}`,
        category: 'Severe Storm',
        severityLabel: 'Moderate',
        lat: Number((anchor.lat + 0.14).toFixed(3)),
        lng: Number((anchor.lng - 0.18).toFixed(3)),
        distanceKm: 24,
        updatedAt: new Date().toISOString(),
      },
    ],
    syncedAt: new Date().toISOString(),
  };
}

interface EonetEventRaw {
  id: string;
  title: string;
  categories?: { title?: string }[];
  geometry?: { date?: string; coordinates?: number[] }[];
}

interface UsgsFeatureRaw {
  id: string;
  properties?: { title?: string; mag?: number; time?: number };
  geometry?: { coordinates?: [number, number, number] };
}

interface RainViewerMapsRaw {
  host?: string;
  radar?: { past?: { path?: string; time?: number }[] };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function collectEonetEvents(
  eonetRes: PromiseSettledResult<{ events?: EonetEventRaw[] }>,
  anchor: GeoAnchor
): { events: SatelliteHazardEvent[]; activeGlobalEvents: number } {
  const events: SatelliteHazardEvent[] = [];
  if (eonetRes.status !== 'fulfilled' || !Array.isArray(eonetRes.value.events)) {
    return { events, activeGlobalEvents: 0 };
  }
  const rawEvents = eonetRes.value.events;
  for (const ev of rawEvents) {
    const geom = ev.geometry?.[ev.geometry.length - 1];
    const coords = geom?.coordinates;
    if (!coords || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isNaN(lat) || Number.isNaN(lng)) continue;
    const dist = Math.round(haversineKm(anchor.lat, anchor.lng, lat, lng));
    events.push({
      id: `EO-${ev.id}`,
      title: ev.title,
      category: ev.categories?.[0]?.title ?? 'Environmental Event',
      severityLabel: dist < 500 ? 'Regional Alert' : 'Global Monitor',
      lat,
      lng,
      distanceKm: dist,
      updatedAt: geom?.date ?? new Date().toISOString(),
    });
  }
  return { events, activeGlobalEvents: rawEvents.length };
}

function collectUsgsSeismic(
  usgsRes: PromiseSettledResult<{ features?: UsgsFeatureRaw[] }>,
  anchor: GeoAnchor
): { events: SatelliteHazardEvent[]; nearbySeismicCount: number; maxSeismicMagnitude: number | null } {
  const events: SatelliteHazardEvent[] = [];
  let nearbySeismicCount = 0;
  let maxSeismicMagnitude: number | null = null;
  if (usgsRes.status !== 'fulfilled' || !Array.isArray(usgsRes.value.features)) {
    return { events, nearbySeismicCount, maxSeismicMagnitude };
  }
  for (const f of usgsRes.value.features) {
    const mag = Number(f.properties?.mag ?? 0);
    const coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    const dist = Math.round(haversineKm(anchor.lat, anchor.lng, lat, lng));
    if (dist <= 1500) nearbySeismicCount += 1;
    if (maxSeismicMagnitude === null || mag > maxSeismicMagnitude) {
      maxSeismicMagnitude = Number(mag.toFixed(1));
    }
    if (dist <= 1500 || mag >= 5.0) {
      events.push({
        id: `EQ-${f.id}`,
        title: f.properties?.title ?? `M${mag.toFixed(1)} Seismic Event`,
        category: 'Seismic Sensor',
        severityLabel: mag >= 5.5 ? 'Major Tremor' : `M${mag.toFixed(1)}`,
        lat,
        lng,
        distanceKm: dist,
        updatedAt: f.properties?.time
          ? new Date(f.properties.time).toISOString()
          : new Date().toISOString(),
      });
    }
  }
  return { events, nearbySeismicCount, maxSeismicMagnitude };
}

function extractRadarTilePath(radarRes: PromiseSettledResult<RainViewerMapsRaw>): string | null {
  if (radarRes.status !== 'fulfilled') return null;
  const past = radarRes.value.radar?.past;
  const latest = past && past.length > 0 ? past[past.length - 1] : null;
  return radarRes.value.host && latest?.path
    ? `${radarRes.value.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`
    : null;
}

/**
 * Fetches live orbital event tracking (NASA EONET), regional seismic feeds (USGS),
 * and precipitation radar overlays (RainViewer) with automatic synthetic fallback.
 */
export async function fetchLiveSatelliteTelemetry(
  anchor: GeoAnchor,
  weather?: LiveWeatherTelemetry
): Promise<LiveSatelliteTelemetry> {
  if (process.env.VITEST === 'true') {
    return buildSyntheticSatelliteTelemetry(anchor, weather);
  }

  try {
    return await satelliteBreaker.execute(
      async () => {
        const [eonetRes, usgsRes, radarRes] = await Promise.allSettled([
          fetchJsonWithTimeout<{ events?: EonetEventRaw[] }>(
            'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=20',
            4500
          ),
          fetchJsonWithTimeout<{ features?: UsgsFeatureRaw[] }>(
            'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
            4500
          ),
          fetchJsonWithTimeout<RainViewerMapsRaw>(
            'https://api.rainviewer.com/public/weather-maps.json',
            3500
          ),
        ]);

        const anyLiveSuccess =
          eonetRes.status === 'fulfilled' ||
          usgsRes.status === 'fulfilled' ||
          radarRes.status === 'fulfilled';
        if (!anyLiveSuccess) {
          throw new Error('All live satellite/seismic feeds unreachable');
        }

        const eonet = collectEonetEvents(eonetRes, anchor);
        const seismic = collectUsgsSeismic(usgsRes, anchor);
        const events = [...eonet.events, ...seismic.events].sort(
          (a, b) => a.distanceKm - b.distanceKm
        );
        const cloudCoverPct = weather?.cloudCoverPct ?? 48;
        const precip = weather?.precipitationMm ?? 4;

        return {
          source: 'LIVE_SATELLITE_FEED',
          uplinkStatus: 'CONNECTED',
          passLabel: 'LEO-EO + Seismic + Precipitation Radar',
          activeGlobalEvents: eonet.activeGlobalEvents,
          nearbySeismicCount: seismic.nearbySeismicCount,
          maxSeismicMagnitude: seismic.maxSeismicMagnitude,
          cloudCoverPct,
          uavVisibilityKm: estimateVisibilityKm(cloudCoverPct, precip),
          radarTilePath: extractRadarTilePath(radarRes),
          events: events.slice(0, 6),
          syncedAt: new Date().toISOString(),
        };
      },
      { retries: 1, baseDelayMs: 200 }
    );
  } catch {
    return buildSyntheticSatelliteTelemetry(anchor, weather);
  }
}
