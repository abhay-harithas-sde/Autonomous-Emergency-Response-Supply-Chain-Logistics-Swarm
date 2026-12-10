import { MapNode, RoadEdge, Vehicle } from '../../shared/types';

export interface RouteResult {
  reachable: boolean;
  nodeIds: string[];
  edgeIds: string[];
  totalDistanceKm: number;
  etaMinutes: number;
  safetyScore: number; // 0..100
  cautionCount: number;
}

interface AStarEntry {
  nodeId: string;
  g: number;
  f: number;
}

function euclideanHeuristicKm(a: MapNode, b: MapNode): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  // Scale map pixels roughly to km (~0.09 km/px)
  return Math.hypot(dx, dy) * 0.085;
}

/** Determines whether a vehicle class can safely traverse an edge given its capabilities and hazard state. */
export function canVehicleUseEdge(
  edge: RoadEdge,
  vehicle: Pick<Vehicle, 'canFly' | 'canTraverseFlood'>,
  ignoreHazards = false
): boolean {
  if (edge.roadType === 'AIR_CORRIDOR') {
    return vehicle.canFly;
  }
  if (vehicle.canFly) {
    // UAVs prefer air corridors or can fly above road segments
    return true;
  }
  if (ignoreHazards) {
    return true;
  }
  if (edge.status === 'BLOCKED') {
    // Amphibious craft can cross flood-blocked non-manually-collapsed bridges/roads if reason isn't structural collapse
    if (
      vehicle.canTraverseFlood &&
      !edge.manuallyBlocked &&
      edge.hazardReason &&
      !edge.hazardReason.toLowerCase().includes('collapse') &&
      !edge.hazardReason.toLowerCase().includes('landslide')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

/** Calculates effective traversal cost, travel minutes, and safety penalty for a road segment. */
export function computeEdgeWeightAndSafety(
  edge: RoadEdge,
  vehicle: Pick<Vehicle, 'speedKmh' | 'canFly' | 'canTraverseFlood'>,
  ignoreHazards = false
): { cost: number; minutes: number; safetyPenalty: number } {
  const effectiveSpeed = vehicle.canFly
    ? vehicle.speedKmh
    : Math.min(vehicle.speedKmh, edge.baseSpeedKmh) / Math.max(1, edge.trafficFactor);

  const minutes = (edge.distanceKm / Math.max(12, effectiveSpeed)) * 60;

  if (ignoreHazards || vehicle.canFly) {
    return { cost: minutes, minutes, safetyPenalty: edge.status === 'BLOCKED' ? 8 : 0 };
  }

  let riskPenalty = 0;
  let safetyPenalty = 0;

  if (edge.status === 'CAUTION') {
    riskPenalty = 14 + edge.floodRisk * 18;
    safetyPenalty = 12 + edge.floodRisk * 10;
  } else if (edge.status === 'BLOCKED') {
    // Only amphibious craft reach here
    riskPenalty = 22;
    safetyPenalty = 18;
  } else {
    riskPenalty = edge.floodRisk * 4;
    safetyPenalty = edge.floodRisk * 4;
  }

  return {
    cost: minutes + riskPenalty,
    minutes,
    safetyPenalty,
  };
}

/** Runs hazard-aware A* pathfinding between two graph nodes for a given vehicle profile. */
export function findOptimalRoute(
  startNodeId: string,
  goalNodeId: string,
  nodes: MapNode[],
  edges: RoadEdge[],
  vehicle: Pick<Vehicle, 'speedKmh' | 'canFly' | 'canTraverseFlood'>,
  ignoreHazards = false
): RouteResult {
  if (startNodeId === goalNodeId) {
    return {
      reachable: true,
      nodeIds: [startNodeId],
      edgeIds: [],
      totalDistanceKm: 0,
      etaMinutes: 0,
      safetyScore: 100,
      cautionCount: 0,
    };
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const goalNode = nodeMap.get(goalNodeId);
  if (!nodeMap.has(startNodeId) || !goalNode) {
    return { reachable: false, nodeIds: [], edgeIds: [], totalDistanceKm: 0, etaMinutes: Infinity, safetyScore: 0, cautionCount: 0 };
  }

  // Build adjacency list (undirected graph)
  const adj = new Map<string, { neighborId: string; edge: RoadEdge }[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const edge of edges) {
    if (!canVehicleUseEdge(edge, vehicle, ignoreHazards)) continue;
    adj.get(edge.from)?.push({ neighborId: edge.to, edge });
    adj.get(edge.to)?.push({ neighborId: edge.from, edge });
  }

  const open: AStarEntry[] = [{ nodeId: startNodeId, g: 0, f: 0 }];
  const gScore = new Map<string, number>([[startNodeId, 0]]);
  const cameFrom = new Map<string, { prevNode: string; edge: RoadEdge }>();
  const closed = new Set<string>();

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const current = open.shift()!;
    if (current.nodeId === goalNodeId) {
      // Reconstruct path
      const nodeIds: string[] = [goalNodeId];
      const edgeIds: string[] = [];
      let totalDistanceKm = 0;
      let etaMinutes = 0;
      let totalSafetyPenalty = 0;
      let cautionCount = 0;

      let cursor = goalNodeId;
      while (cameFrom.has(cursor)) {
        const step = cameFrom.get(cursor)!;
        nodeIds.unshift(step.prevNode);
        edgeIds.unshift(step.edge.id);
        totalDistanceKm += step.edge.distanceKm;
        const w = computeEdgeWeightAndSafety(step.edge, vehicle, ignoreHazards);
        etaMinutes += w.minutes;
        totalSafetyPenalty += w.safetyPenalty;
        if (step.edge.status === 'CAUTION') cautionCount += 1;
        cursor = step.prevNode;
      }

      return {
        reachable: true,
        nodeIds,
        edgeIds,
        totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
        etaMinutes: Math.max(1, Math.round(etaMinutes)),
        safetyScore: Math.max(15, Math.min(100, Math.round(100 - totalSafetyPenalty))),
        cautionCount,
      };
    }

    closed.add(current.nodeId);

    for (const { neighborId, edge } of adj.get(current.nodeId) ?? []) {
      if (closed.has(neighborId)) continue;
      const { cost } = computeEdgeWeightAndSafety(edge, vehicle, ignoreHazards);
      const tentativeG = current.g + cost;
      const prevBest = gScore.get(neighborId) ?? Infinity;
      if (tentativeG < prevBest) {
        gScore.set(neighborId, tentativeG);
        cameFrom.set(neighborId, { prevNode: current.nodeId, edge });
        const neighborNode = nodeMap.get(neighborId)!;
        const hMinutes = (euclideanHeuristicKm(neighborNode, goalNode) / Math.max(20, vehicle.speedKmh)) * 60;
        const existing = open.find((e) => e.nodeId === neighborId);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + hMinutes;
        } else {
          open.push({ nodeId: neighborId, g: tentativeG, f: tentativeG + hMinutes });
        }
      }
    }
  }

  return {
    reachable: false,
    nodeIds: [],
    edgeIds: [],
    totalDistanceKm: 0,
    etaMinutes: Infinity,
    safetyScore: 0,
    cautionCount: 0,
  };
}
