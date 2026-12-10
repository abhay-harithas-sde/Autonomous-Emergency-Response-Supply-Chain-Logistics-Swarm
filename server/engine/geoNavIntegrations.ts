import {
  GeoAnchor,
  IndiaGovAlert,
  IndiaGovTelemetry,
  MapNode,
  NavicConstellationStatus,
  NavicSatelliteLock,
} from '../../shared/types';
import { xyToLatLng } from '../../shared/scenarios';
import { googleRoutesBreaker, indiaGovBreaker } from './resilience';
import { fetchOsrmRoadGeometry, type OsrmGeometryResult } from './osrmIntegration';

const ROUTE_CACHE_TTL_MS = 15 * 60_000;
const ROUTE_CACHE_MAX_ENTRIES = 120;

interface CachedRouteEntry {
  expiresAt: number;
  value: EnhancedRouteGeometry;
}

const roadGeometryCache = new Map<string, CachedRouteEntry>();

/** Clears the cached road geometry entries (primarily for deterministic testing). */
export function clearRouteGeometryCache(): void {
  roadGeometryCache.clear();
}

/** Returns current route geometry LRU cache occupancy and capacity. */
export function getRouteCacheStats(): { entries: number; maxEntries: number; ttlMs: number } {
  return {
    entries: roadGeometryCache.size,
    maxEntries: ROUTE_CACHE_MAX_ENTRIES,
    ttlMs: ROUTE_CACHE_TTL_MS,
  };
}

function storeCachedGeometry(key: string, value: EnhancedRouteGeometry): void {
  if (roadGeometryCache.size >= ROUTE_CACHE_MAX_ENTRIES) {
    const oldestKey = roadGeometryCache.keys().next().value;
    if (oldestKey) roadGeometryCache.delete(oldestKey);
  }
  roadGeometryCache.set(key, { expiresAt: Date.now() + ROUTE_CACHE_TTL_MS, value });
}

export const BHUVAN_WMS_ENDPOINT = 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms';
export const BHUVAN_BASE_LAYER = 'india4';
export const BHUVAN_ROAD_LAYER = 'mmi:india_roads';
export const BHUVAN_WATER_LAYER = 'basemap:waterbody_DEM';

const NAVIC_SLOTS: {
  prn: string;
  orbitType: 'GEO' | 'IGSO';
  longitudeDeg: number;
  inclinationDeg: number;
  band: 'L5 + S' | 'L1 + L5 + S';
}[] = [
  { prn: 'IRNSS-1B', orbitType: 'IGSO', longitudeDeg: 55.0, inclinationDeg: 29, band: 'L5 + S' },
  { prn: 'IRNSS-1C', orbitType: 'GEO', longitudeDeg: 83.0, inclinationDeg: 5, band: 'L5 + S' },
  { prn: 'IRNSS-1D', orbitType: 'IGSO', longitudeDeg: 111.75, inclinationDeg: 30, band: 'L5 + S' },
  { prn: 'IRNSS-1E', orbitType: 'IGSO', longitudeDeg: 111.75, inclinationDeg: 28, band: 'L5 + S' },
  { prn: 'IRNSS-1F', orbitType: 'GEO', longitudeDeg: 32.5, inclinationDeg: 5, band: 'L5 + S' },
  { prn: 'IRNSS-1I', orbitType: 'IGSO', longitudeDeg: 55.0, inclinationDeg: 29, band: 'L5 + S' },
  { prn: 'NVS-01 (1J)', orbitType: 'GEO', longitudeDeg: 129.5, inclinationDeg: 5, band: 'L1 + L5 + S' },
];

function computeGeostationaryLookAngles(
  userLatDeg: number,
  userLngDeg: number,
  satLngDeg: number
): { elevationDeg: number; azimuthDeg: number } {
  const deg2rad = Math.PI / 180;
  const rad2deg = 180 / Math.PI;
  const Re = 6378.137;
  const Rgeo = 42164.0;
  const ratio = Re / Rgeo;

  const lat = userLatDeg * deg2rad;
  const dLon = (satLngDeg - userLngDeg) * deg2rad;
  const cosGamma = Math.cos(lat) * Math.cos(dLon);
  const sinGamma = Math.sqrt(Math.max(0, 1 - cosGamma * cosGamma));

  const elevationRad = Math.atan2(cosGamma - ratio, sinGamma);
  const elevationDeg = Number((elevationRad * rad2deg).toFixed(1));

  const yAz = Math.sin(dLon);
  const xAz = Math.tan(lat) === 0 ? -Math.cos(dLon) : -Math.sin(lat) * Math.cos(dLon);
  const rawAz = Math.atan2(yAz, xAz) * rad2deg;
  const azimuthDeg = Number(((rawAz + 360) % 360).toFixed(1));

  return { elevationDeg, azimuthDeg };
}

/** Computes orbital elevation/azimuth look-angles and receiver PDOP across NavIC IRNSS satellites. */
export function computeNavicConstellationStatus(anchor: GeoAnchor): NavicConstellationStatus {
  const inPrimaryIndia =
    anchor.lat >= -30 && anchor.lat <= 50 && anchor.lng >= 30 && anchor.lng <= 130;
  const inExtended =
    anchor.lat >= -50 && anchor.lat <= 65 && anchor.lng >= 10 && anchor.lng <= 150;

  const coverageZone: NavicConstellationStatus['coverageZone'] = inPrimaryIndia
    ? 'PRIMARY_INDIA'
    : inExtended
      ? 'EXTENDED_REGIONAL'
      : 'OUTSIDE';

  const satellites: NavicSatelliteLock[] = NAVIC_SLOTS.map((slot) => {
    const { elevationDeg, azimuthDeg } = computeGeostationaryLookAngles(
      anchor.lat,
      anchor.lng,
      slot.longitudeDeg
    );
    return {
      prn: slot.prn,
      orbitType: slot.orbitType,
      longitudeDeg: slot.longitudeDeg,
      elevationDeg,
      azimuthDeg,
      band: slot.band,
      locked: elevationDeg >= 5.0,
    };
  });

  const lockedCount = satellites.filter((s) => s.locked).length;
  const pdopEstimate =
    lockedCount >= 6 ? 1.8 : lockedCount >= 4 ? 2.4 : lockedCount >= 2 ? 4.2 : 9.9;
  const nominalAccuracyMeters =
    coverageZone === 'PRIMARY_INDIA' ? Number((pdopEstimate * 1.15).toFixed(1)) : 8.5;

  return {
    system: 'NavIC (IRNSS)',
    coverageZone,
    lockedCount,
    totalTracked: satellites.length,
    pdopEstimate,
    nominalAccuracyMeters,
    dualFrequencyBand: 'L5 (1176.45 MHz) + S (2492.028 MHz)',
    satellites,
    computedAt: new Date().toISOString(),
  };
}

/** Builds fallback NDMA SACHET alert payload aligned with Bhuvan WMS endpoints. */
export function buildFallbackIndiaGovTelemetry(anchor: GeoAnchor): IndiaGovTelemetry {
  return {
    bhuvanWmsUrl: BHUVAN_WMS_ENDPOINT,
    bhuvanBaseLayer: BHUVAN_BASE_LAYER,
    bhuvanRoadLayer: BHUVAN_ROAD_LAYER,
    bhuvanWaterLayer: BHUVAN_WATER_LAYER,
    sachetSource: 'NDMA_FALLBACK',
    alerts: [
      {
        identifier: 'NDMA-STANDBY-01',
        disasterType: 'Meteorological Watch',
        severity: 'ADVISORY',
        severityLevel: 'Moderate',
        areaDescription: anchor.regionLabel,
        warningMessage: `Regional monitoring active for ${anchor.regionLabel}.`,
        effectiveStart: new Date().toISOString(),
        effectiveEnd: new Date(Date.now() + 12 * 3600_000).toISOString(),
      },
    ],
    syncedAt: new Date().toISOString(),
  };
}

interface RawSachetItem {
  identifier?: string | number;
  disaster_type?: string;
  severity?: string;
  severity_level?: string;
  area_description?: string;
  warning_message?: string;
  effective_start_time?: string;
  effective_end_time?: string;
}

/** Fetches live India NDMA SACHET CAP disaster alerts prioritized for the active theater. */
export async function fetchNdmaSachetAlerts(anchor: GeoAnchor): Promise<IndiaGovTelemetry> {
  if (process.env.VITEST === 'true') {
    return buildFallbackIndiaGovTelemetry(anchor);
  }

  try {
    return await indiaGovBreaker.execute(
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(
            'https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails',
            { signal: controller.signal }
          );
          if (!res.ok) throw new Error(`NDMA SACHET HTTP ${res.status}`);
          const raw = (await res.json()) as RawSachetItem[];
          if (!Array.isArray(raw)) throw new Error('Invalid SACHET CAP payload');

          const regionHints = anchor.regionLabel
            .toLowerCase()
            .split(/[^a-z]+/)
            .filter((w) => w.length >= 4);

          const mapped: IndiaGovAlert[] = raw.map((item) => ({
            identifier: String(item.identifier ?? 'NDMA-CAP'),
            disasterType: String(item.disaster_type ?? 'Hazard Alert'),
            severity: String(item.severity ?? 'WATCH'),
            severityLevel: String(item.severity_level ?? 'Moderate'),
            areaDescription: String(item.area_description ?? 'India Region'),
            warningMessage: String(item.warning_message ?? '').slice(0, 280),
            effectiveStart: String(item.effective_start_time ?? ''),
            effectiveEnd: String(item.effective_end_time ?? ''),
          }));

          // Prioritize alerts mentioning the current Indian state/region
          mapped.sort((a, b) => {
            const aMatch = regionHints.some((h) => a.areaDescription.toLowerCase().includes(h))
              ? 1
              : 0;
            const bMatch = regionHints.some((h) => b.areaDescription.toLowerCase().includes(h))
              ? 1
              : 0;
            return bMatch - aMatch;
          });

          return {
            bhuvanWmsUrl: BHUVAN_WMS_ENDPOINT,
            bhuvanBaseLayer: BHUVAN_BASE_LAYER,
            bhuvanRoadLayer: BHUVAN_ROAD_LAYER,
            bhuvanWaterLayer: BHUVAN_WATER_LAYER,
            sachetSource: 'NDMA_SACHET_LIVE',
            alerts: mapped.slice(0, 8),
            syncedAt: new Date().toISOString(),
          };
        } finally {
          clearTimeout(timer);
        }
      },
      { retries: 1, baseDelayMs: 250 }
    );
  } catch {
    return buildFallbackIndiaGovTelemetry(anchor);
  }
}

/** Builds an interactive Google Maps satellite theater link centered on the scenario anchor. */
export function buildGoogleMapsTheaterUrl(anchor: GeoAnchor): string {
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${anchor.lat},${anchor.lng}&zoom=${anchor.zoom}&basemap=satellite`;
}

/** Builds a turn-by-turn Google Maps driving directions URL between two graph nodes. */
export function buildGoogleMapsDirectionsUrl(
  fromNode: MapNode,
  toNode: MapNode,
  anchor: GeoAnchor
): string {
  const [lat1, lng1] = xyToLatLng(fromNode.x, fromNode.y, anchor);
  const [lat2, lng2] = xyToLatLng(toNode.x, toNode.y, anchor);
  return `https://www.google.com/maps/dir/?api=1&origin=${lat1},${lng1}&destination=${lat2},${lng2}&travelmode=driving`;
}

function decodeGooglePolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push([Number((lat / 1e5).toFixed(5)), Number((lng / 1e5).toFixed(5))]);
  }
  return coords;
}

export interface EnhancedRouteGeometry extends OsrmGeometryResult {
  routeProvider: 'GOOGLE_ROUTES_API' | 'OSRM_API' | 'EUCLIDEAN_FALLBACK';
  googleMapsDirUrl: string;
}

/** Resolves road geometry via Google Routes API or OSRM with TTL caching and Euclidean fallback. */
export async function fetchUnifiedRoadGeometry(
  fromNode: MapNode,
  toNode: MapNode,
  anchor: GeoAnchor
): Promise<EnhancedRouteGeometry & { cached?: boolean }> {
  const googleMapsDirUrl = buildGoogleMapsDirectionsUrl(fromNode, toNode, anchor);
  const cacheKey = `${fromNode.id}->${toNode.id}:${anchor.lat.toFixed(3)},${anchor.lng.toFixed(3)}`;
  const cached = roadGeometryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }
  if (cached) {
    roadGeometryCache.delete(cacheKey);
  }
  const googleKey =
    process.env.GOOGLE_MAPS_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();

  if (googleKey && process.env.VITEST !== 'true') {
    const [lat1, lng1] = xyToLatLng(fromNode.x, fromNode.y, anchor);
    const [lat2, lng2] = xyToLatLng(toNode.x, toNode.y, anchor);
    try {
      const result = await googleRoutesBreaker.execute(
        async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4000);
          try {
            const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': googleKey,
                'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
              },
              body: JSON.stringify({
                origin: { location: { latLng: { latitude: lat1, longitude: lng1 } } },
                destination: { location: { latLng: { latitude: lat2, longitude: lng2 } } },
                travelMode: 'DRIVE',
                routingPreference: 'TRAFFIC_AWARE',
              }),
              signal: controller.signal,
            });
            if (!res.ok) throw new Error(`Google Routes HTTP ${res.status}`);
            const data = (await res.json()) as {
              routes?: {
                distanceMeters?: number;
                duration?: string;
                polyline?: { encodedPolyline?: string };
              }[];
            };
            const first = data.routes?.[0];
            if (!first?.polyline?.encodedPolyline) throw new Error('No Google route');
            const coordinates = decodeGooglePolyline(first.polyline.encodedPolyline);
            const sec = Number(String(first.duration ?? '0s').replace('s', '')) || 600;
            return {
              source: 'OSRM_API' as const,
              routeProvider: 'GOOGLE_ROUTES_API' as const,
              fromNodeId: fromNode.id,
              toNodeId: toNode.id,
              distanceKm: Number(((first.distanceMeters ?? 1000) / 1000).toFixed(1)),
              durationMin: Math.max(1, Math.round(sec / 60)),
              coordinates,
              googleMapsDirUrl,
            };
          } finally {
            clearTimeout(timer);
          }
        },
        { retries: 1, baseDelayMs: 200 }
      );
      storeCachedGeometry(cacheKey, result);
      return result;
    } catch {
      // Fall back to OSRM / Euclidean cleanly
    }
  }

  const osrm = await fetchOsrmRoadGeometry(fromNode, toNode, anchor);
  const unified: EnhancedRouteGeometry = {
    ...osrm,
    routeProvider: osrm.source,
    googleMapsDirUrl,
  };
  storeCachedGeometry(cacheKey, unified);
  return unified;
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Exports an IRNSS/NavIC annotated GPX 1.1 route and track document for a corridor. */
export function buildNavicGpxCorridor(
  fromNode: MapNode,
  toNode: MapNode,
  coordinates: [number, number][],
  navic: NavicConstellationStatus
): string {
  const nowIso = new Date().toISOString();
  const rtePoints = [
    { name: fromNode.name, coords: coordinates[0] },
    { name: toNode.name, coords: coordinates[coordinates.length - 1] },
  ]
    .map(
      (w) =>
        `    <rtept lat="${w.coords[0]}" lon="${w.coords[1]}"><name>${escapeXml(w.name)}</name></rtept>`
    )
    .join('\n');

  const trkPoints = coordinates
    .map((c) => `      <trkpt lat="${c[0]}" lon="${c[1]}" />`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PathWeave Emergency Logistics - NavIC IRNSS Export" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(fromNode.name)} to ${escapeXml(toNode.name)} (NavIC ${navic.lockedCount}/${navic.totalTracked} Locked)</name>
    <desc>Coverage: ${navic.coverageZone} | Band: ${escapeXml(navic.dualFrequencyBand)} | PDOP: ${navic.pdopEstimate}</desc>
    <time>${nowIso}</time>
  </metadata>
  <rte>
    <name>${escapeXml(fromNode.id)}-${escapeXml(toNode.id)}</name>
${rtePoints}
  </rte>
  <trk>
    <name>Emergency Relief Detour</name>
    <trkseg>
${trkPoints}
    </trkseg>
  </trk>
</gpx>`;
}
