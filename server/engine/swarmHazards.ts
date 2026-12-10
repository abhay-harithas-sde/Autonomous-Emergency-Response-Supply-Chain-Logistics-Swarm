import type { MapNode, RoadEdge, WeatherCell } from '../../shared/types';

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
