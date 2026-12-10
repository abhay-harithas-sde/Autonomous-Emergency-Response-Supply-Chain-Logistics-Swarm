import { GeoAnchor, MapNode } from '../../shared/types';
import { xyToLatLng } from '../../shared/scenarios';
import { osrmBreaker } from './resilience';

export interface OsrmGeometryResult {
  source: 'OSRM_API' | 'EUCLIDEAN_FALLBACK';
  fromNodeId: string;
  toNodeId: string;
  coordinates: [number, number][]; // [lat, lng][]
  distanceKm: number;
  durationMin: number;
}

const geometryCache = new Map<string, OsrmGeometryResult>();

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Builds straight-line geodetic geometry and estimated ETA when road routing is unreachable. */
export function buildEuclideanGeometry(
  fromNode: MapNode,
  toNode: MapNode,
  anchor: GeoAnchor
): OsrmGeometryResult {
  const [lat1, lng1] = xyToLatLng(fromNode.x, fromNode.y, anchor);
  const [lat2, lng2] = xyToLatLng(toNode.x, toNode.y, anchor);
  const dist = Number(haversineKm(lat1, lng1, lat2, lng2).toFixed(1));
  return {
    source: 'EUCLIDEAN_FALLBACK',
    fromNodeId: fromNode.id,
    toNodeId: toNode.id,
    coordinates: [
      [lat1, lng1],
      [lat2, lng2],
    ],
    distanceKm: dist,
    durationMin: Math.max(2, Math.round((dist / 55) * 60)),
  };
}

/** Fetches simplified driving road geometry from public OSRM with circuit-breaker fallback. */
export async function fetchOsrmRoadGeometry(
  fromNode: MapNode,
  toNode: MapNode,
  anchor: GeoAnchor
): Promise<OsrmGeometryResult> {
  const cacheKey = `${anchor.regionLabel}:${fromNode.id}->${toNode.id}`;
  const cached = geometryCache.get(cacheKey);
  if (cached) return cached;

  const [lat1, lng1] = xyToLatLng(fromNode.x, fromNode.y, anchor);
  const [lat2, lng2] = xyToLatLng(toNode.x, toNode.y, anchor);
  const url = `https://router.project-osrm.org/route/v1/driving/${lng1},${lat1};${lng2},${lat2}?overview=simplified&geometries=geojson`;

  try {
    const result = await osrmBreaker.execute(
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
          const data = (await res.json()) as {
            routes?: {
              distance?: number;
              duration?: number;
              geometry?: { coordinates?: [number, number][] };
            }[];
          };
          const route = data.routes?.[0];
          const rawCoords = route?.geometry?.coordinates;
          if (!route || !rawCoords || rawCoords.length < 2) {
            throw new Error('Empty OSRM route geometry');
          }
          return {
            source: 'OSRM_API' as const,
            fromNodeId: fromNode.id,
            toNodeId: toNode.id,
            coordinates: rawCoords.map(([lng, lat]) => [lat, lng] as [number, number]),
            distanceKm: Number(((route.distance ?? 0) / 1000).toFixed(1)),
            durationMin: Math.max(1, Math.round((route.duration ?? 60) / 60)),
          };
        } finally {
          clearTimeout(timer);
        }
      },
      { retries: 1, baseDelayMs: 200 }
    );
    geometryCache.set(cacheKey, result);
    return result;
  } catch {
    return buildEuclideanGeometry(fromNode, toNode, anchor);
  }
}
