import type {
  IndiaGovTelemetry,
  LiveSatelliteTelemetry,
  LiveWeatherTelemetry,
  MapNode,
  ReliefHub,
  RoadEdge,
  WeatherCell,
} from '../../shared/types';

/**
 * Computes minimum Euclidean distance between a hazard cell center (px, py)
 * and a road corridor line segment [(x1, y1), (x2, y2)].
 */
export function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Advances active storm/hazard cells one simulation step and bounces them off theater bounds.
 */
export function advanceWeatherCellsInPlace(weatherCells: WeatherCell[]): void {
  for (const cell of weatherCells) {
    if (!cell.active) continue;
    cell.x += cell.vx;
    cell.y += cell.vy;
    if (cell.x < 140 || cell.x > 910) cell.vx *= -1;
    if (cell.y < 80 || cell.y > 570) cell.vy *= -1;
  }
}

/**
 * Evaluates all road corridors and nodes against active weather/hazard cells,
 * updating edge statuses, traffic multipliers, and node isolation states.
 */
export function evaluateNetworkHazards(
  nodes: MapNode[],
  edges: RoadEdge[],
  weatherCells: WeatherCell[]
): { newlyBlocked: RoadEdge[]; newlyCleared: RoadEdge[] } {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const newlyBlocked: RoadEdge[] = [];
  const newlyCleared: RoadEdge[] = [];

  for (const edge of edges) {
    if (edge.roadType === 'AIR_CORRIDOR') {
      edge.status = 'OPEN';
      edge.trafficFactor = 1.0;
      continue;
    }

    if (edge.manuallyBlocked) {
      edge.status = 'BLOCKED';
      edge.trafficFactor = 4.0;
      continue;
    }

    const n1 = nodeMap.get(edge.from);
    const n2 = nodeMap.get(edge.to);
    if (!n1 || !n2) continue;

    let maxImpact = 0;
    let worstCell: WeatherCell | null = null;

    for (const cell of weatherCells) {
      if (!cell.active) continue;
      const dist = pointToSegmentDist(cell.x, cell.y, n1.x, n1.y, n2.x, n2.y);
      if (dist <= cell.radius * 1.15) {
        const proximity = Math.max(0, 1 - dist / (cell.radius * 1.15));
        const impact = proximity * (cell.severity / 5) * (0.45 + edge.floodRisk * 0.75);
        if (impact > maxImpact) {
          maxImpact = impact;
          worstCell = cell;
        }
      }
    }

    const prevStatus = edge.status;
    if (maxImpact >= 0.42 && worstCell) {
      edge.status = 'BLOCKED';
      edge.trafficFactor = 3.5;
      edge.hazardReason =
        worstCell.type === 'LANDSLIDE_ZONE'
          ? `Rockslide (${worstCell.name})`
          : worstCell.type === 'AFTERSHOCK_ZONE'
            ? `Seismic Damage (${worstCell.name})`
            : `Flooded ${edge.roadType === 'BRIDGE' ? 'Bridge' : 'Roadway'} (${worstCell.rainfallMmHr}mm/hr)`;
      if (prevStatus !== 'BLOCKED') newlyBlocked.push(edge);
    } else if (maxImpact >= 0.18 && worstCell) {
      edge.status = 'CAUTION';
      edge.trafficFactor = 1.55;
      edge.hazardReason = `High wind/water runoff (${worstCell.windKmh} km/h)`;
    } else {
      edge.status = 'OPEN';
      edge.trafficFactor = 1.0;
      edge.hazardReason = undefined;
      if (prevStatus === 'BLOCKED') newlyCleared.push(edge);
    }
  }

  for (const node of nodes) {
    const incidentGround = edges.filter(
      (e) => e.roadType !== 'AIR_CORRIDOR' && (e.from === node.id || e.to === node.id)
    );
    const openGround = incidentGround.filter((e) => e.status !== 'BLOCKED');
    if (incidentGround.length > 0 && openGround.length === 0) {
      node.status = 'ISOLATED';
    } else if (openGround.some((e) => e.status === 'CAUTION')) {
      node.status = 'DEGRADED';
    } else {
      node.status = 'OPERATIONAL';
    }
  }

  return { newlyBlocked, newlyCleared };
}

export interface CorridorForecastHazard {
  edgeId: string;
  from: string;
  to: string;
  etaTicks: number;
  projectedStatus: 'BLOCKED' | 'CAUTION';
  hazardName: string;
  projectedImpact: number;
}

/**
 * Projects active weather fronts forward along their (vx, vy) vectors
 * to warn dispatchers of currently open corridors expected to flood or close.
 */
export function forecastIncomingCorridorHazards(
  nodes: MapNode[],
  edges: RoadEdge[],
  weatherCells: WeatherCell[],
  lookaheadTicks = 15
): CorridorForecastHazard[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const activeCells = weatherCells.filter((c) => c.active && (c.vx !== 0 || c.vy !== 0));
  if (activeCells.length === 0 || lookaheadTicks < 1) return [];

  const atRisk: CorridorForecastHazard[] = [];
  for (const edge of edges) {
    if (edge.roadType === 'AIR_CORRIDOR' || edge.status === 'BLOCKED') continue;
    const n1 = nodeMap.get(edge.from);
    const n2 = nodeMap.get(edge.to);
    if (!n1 || !n2) continue;

    let firstHit: CorridorForecastHazard | null = null;
    for (let dt = 1; dt <= lookaheadTicks && !firstHit; dt++) {
      for (const cell of activeCells) {
        const px = Math.max(50, Math.min(950, cell.x + cell.vx * dt));
        const py = Math.max(50, Math.min(590, cell.y + cell.vy * dt));
        const dist = pointToSegmentDist(px, py, n1.x, n1.y, n2.x, n2.y);
        if (dist > cell.radius * 1.15) continue;
        const proximity = Math.max(0, 1 - dist / (cell.radius * 1.15));
        const impact = proximity * (cell.severity / 5) * (0.45 + edge.floodRisk * 0.75);
        if (impact < 0.18 || (edge.status !== 'OPEN' && impact < 0.42)) continue;
        firstHit = {
          edgeId: edge.id,
          from: edge.from,
          to: edge.to,
          etaTicks: dt,
          projectedStatus: impact >= 0.42 ? 'BLOCKED' : 'CAUTION',
          hazardName: cell.name,
          projectedImpact: Number(impact.toFixed(2)),
        };
        break;
      }
    }
    if (firstHit) atRisk.push(firstHit);
  }

  return atRisk.sort((a, b) => a.etaTicks - b.etaTicks || b.projectedImpact - a.projectedImpact);
}

/**
 * Projects severe NDMA SACHET advisories and nearby high-magnitude USGS seismic tremors
 * onto vulnerable ground corridors by elevating traffic/caution penalties.
 */
export function fuseExternalHazardsIntoCorridors(
  edges: RoadEdge[],
  indiaGov?: IndiaGovTelemetry,
  satellite?: LiveSatelliteTelemetry
): { adjustedEdges: number; reasonSummary: string | null } {
  const severeCap = indiaGov?.alerts.find(
    (a) => a.severity === 'Extreme' || a.severity === 'Severe'
  );
  const strongQuake = satellite?.events.find(
    (e) => e.category.toLowerCase().includes('seismic') && e.distanceKm <= 400
  );

  if (!severeCap && !strongQuake) {
    return { adjustedEdges: 0, reasonSummary: null };
  }

  let adjustedEdges = 0;
  for (const edge of edges) {
    if (edge.roadType === 'AIR_CORRIDOR' || edge.status === 'BLOCKED') continue;
    if (edge.floodRisk >= 0.4 || edge.roadType === 'BRIDGE') {
      edge.trafficFactor = Math.max(edge.trafficFactor, 1.45);
      if (edge.status === 'OPEN') {
        edge.status = 'CAUTION';
        edge.hazardReason = strongQuake
          ? `Orbital Seismic Precaution (${strongQuake.severityLabel})`
          : `NDMA CAP Precaution (${severeCap!.disasterType})`;
      }
      adjustedEdges += 1;
    }
  }

  return {
    adjustedEdges,
    reasonSummary: strongQuake
      ? `${strongQuake.title} (${strongQuake.distanceKm}km)`
      : severeCap
        ? `${severeCap.disasterType} [${severeCap.severity}]`
        : null,
  };
}

/**
 * Calibrates the lead simulated storm cell against live atmospheric wind gusts and rainfall.
 */
export function calibrateWeatherCellFromLive(
  weatherCells: WeatherCell[],
  telemetry: LiveWeatherTelemetry
): void {
  if (telemetry.source !== 'OPEN_METEO_API' || weatherCells.length === 0) return;
  const lead = weatherCells[0];
  lead.windKmh = Math.max(lead.windKmh, Math.round(telemetry.windGustsKmh));
  if (telemetry.precipitationMm > 5) {
    lead.rainfallMmHr = Math.max(lead.rainfallMmHr, Math.round(telemetry.precipitationMm * 10));
  }
}

/**
 * Advances hub reserve depletion countdowns and returns hubs newly escalated to CRITICAL.
 */
export function stepHubDepletionAndEscalate(
  hubs: ReliefHub[]
): { hub: ReliefHub; remainingNeed: number }[] {
  const escalated: { hub: ReliefHub; remainingNeed: number }[] = [];
  for (const hub of hubs) {
    const remainingNeed = Object.values(hub.needs).reduce((a, b) => a + b, 0);
    if (remainingNeed <= 0) continue;
    hub.depletionHoursLeft = Math.max(
      0.2,
      Math.round((hub.depletionHoursLeft - 0.033) * 10) / 10
    );
    if (hub.depletionHoursLeft <= 2.0 && hub.priority !== 'CRITICAL') {
      hub.priority = 'CRITICAL';
      escalated.push({ hub, remainingNeed });
    }
  }
  return escalated;
}

/** Formats concise telemetry log entries for atmospheric, satellite, and India SACHET feeds. */
export function formatExternalFeedAnnouncement(
  kind: 'WEATHER' | 'SATELLITE' | 'SACHET',
  payload: LiveWeatherTelemetry | LiveSatelliteTelemetry | IndiaGovTelemetry
): { severity: 'info' | 'warning'; title: string; detail: string } | null {
  if (kind === 'WEATHER') {
    const t = payload as LiveWeatherTelemetry;
    const isLive = t.source === 'OPEN_METEO_API';
    return {
      severity: isLive ? 'info' : 'warning',
      title: `Live Atmospheric Sync (${isLive ? 'Live Feed' : 'Model'})`,
      detail: `${t.regionLabel} [${t.lat}°N, ${t.lng}°E]: ${t.weatherLabel}, ${t.temperatureC}°C, wind ${t.windSpeedKmh} km/h (gusts ${t.windGustsKmh} km/h), precip ${t.precipitationMm} mm.`,
    };
  }
  if (kind === 'SATELLITE') {
    const s = payload as LiveSatelliteTelemetry;
    return {
      severity: s.uplinkStatus === 'CONNECTED' ? 'info' : 'warning',
      title: `Orbital Satellite Telemetry (${s.uplinkStatus})`,
      detail: `${s.passLabel}: Cloud ${s.cloudCoverPct}%, UAV visibility ${s.uavVisibilityKm} km, ${s.activeGlobalEvents} global active events, ${s.nearbySeismicCount} regional seismic sensors.`,
    };
  }
  const gov = payload as IndiaGovTelemetry;
  if (gov.alerts.length === 0) return null;
  const top = gov.alerts[0];
  return {
    severity: gov.sachetSource === 'NDMA_SACHET_LIVE' ? 'info' : 'warning',
    title: `India Govt SACHET CAP (${gov.sachetSource === 'NDMA_SACHET_LIVE' ? 'LIVE' : 'STANDBY'})`,
    detail: `${top.disasterType} [${top.severity}] — ${top.areaDescription}: ${top.warningMessage.slice(0, 140)}`,
  };
}
