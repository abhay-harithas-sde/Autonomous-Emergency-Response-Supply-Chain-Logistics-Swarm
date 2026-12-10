import {
  MapNode,
  PriorityLevel,
  ReliefOrder,
  RoadEdge,
  SimulationState,
  SUPPLY_META,
  SupplyType,
  SupplierDepot,
  Vehicle,
} from '../../shared/types';
import { findOptimalRoute } from './pathfinder';

export const PRIORITY_RANK: Record<PriorityLevel, number> = {
  CRITICAL: 3,
  HIGH: 2,
  MODERATE: 1,
};

export interface CandidateDispatchPlan {
  depot: SupplierDepot;
  vehicle: Vehicle;
  allocQty: number;
  fullNodeIds: string[];
  fullEdgeIds: string[];
  etaMinutes: number;
  safetyScore: number;
  score: number;
  blockedShortcutReason?: string;
}

const TRIAGE_SUPPLY_ORDER: SupplyType[] = [
  'COLD_CHAIN_MEDS',
  'MEDICAL_KITS',
  'GENERATORS',
  'CLEAN_WATER',
  'MRE_RATIONS',
  'SHELTER_TARPS',
];

/**
 * Generates batched relief orders for unmet hub deficits, prioritized by urgency
 * and depletion time while capping total active queue size to 16.
 */
export function generateOrdersFromHubDeficits(
  state: SimulationState,
  nextId: (prefix: string) => string
): ReliefOrder[] {
  const created: ReliefOrder[] = [];
  let activeCount = state.orders.filter((o) => o.status !== 'DELIVERED').length;
  if (activeCount >= 16) return created;

  const sortedHubs = [...state.hubs].sort((a, b) => {
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pDiff !== 0) return pDiff;
    return a.depletionHoursLeft - b.depletionHoursLeft;
  });

  for (const hub of sortedHubs) {
    for (const supply of TRIAGE_SUPPLY_ORDER) {
      const needed = hub.needs[supply];
      if (needed <= 0) continue;

      const committed = state.orders
        .filter(
          (o) =>
            o.hubId === hub.id &&
            o.supply === supply &&
            o.status !== 'DELIVERED' &&
            o.status !== 'BLOCKED'
        )
        .reduce((sum, o) => sum + o.quantity, 0);

      const deficit = needed - committed;
      if (deficit <= 0) continue;

      const maxChunk = supply === 'GENERATORS' ? 14 : supply === 'COLD_CHAIN_MEDS' ? 35 : 85;
      const batchQty = Math.min(deficit, maxChunk);

      created.push({
        id: nextId('ORD'),
        hubId: hub.id,
        hubName: hub.name,
        supply,
        quantity: batchQty,
        fulfilledQuantity: 0,
        priority: hub.priority,
        status: 'PENDING_TRIAGE',
        rerouteCount: 0,
        createdAtTick: state.tick,
        reasoning: `Triage queued ${batchQty} ${SUPPLY_META[supply].unit} of ${SUPPLY_META[supply].label} (${hub.depletionHoursLeft}h reserve remaining).`,
      });

      activeCount += 1;
      if (activeCount >= 16) {
        return created;
      }
    }
  }

  return created;
}

/**
 * Ranks all eligible (depot, idle vehicle) pairs using two-leg hazard-aware A* paths
 * and multi-objective cost scoring (ETA, safety, coverage ratio, depot reliability).
 */
export function selectBestDispatchPlan(
  order: ReliefOrder,
  hubNodeId: string,
  candidateDepots: SupplierDepot[],
  idleVehicles: Vehicle[],
  nodes: MapNode[],
  edges: RoadEdge[]
): CandidateDispatchPlan | null {
  const meta = SUPPLY_META[order.supply];
  let bestPlan: CandidateDispatchPlan | null = null;

  for (const depot of candidateDepots) {
    const availStock = depot.inventory[order.supply] - depot.reserved[order.supply];

    for (const vehicle of idleVehicles) {
      if (meta.coldChain && !vehicle.coldChain) continue;
      const maxUnitsByWeight = Math.max(1, Math.floor(vehicle.capacityUnits / meta.weightPerUnit));
      const allocQty = Math.min(order.quantity, availStock, maxUnitsByWeight);
      if (allocQty <= 0) continue;

      const leg1 = findOptimalRoute(vehicle.currentNodeId, depot.nodeId, nodes, edges, vehicle);
      if (!leg1.reachable) continue;

      const leg2 = findOptimalRoute(depot.nodeId, hubNodeId, nodes, edges, vehicle);
      if (!leg2.reachable) continue;

      let blockedShortcutReason: string | undefined;
      if (!vehicle.canFly) {
        const direct = findOptimalRoute(depot.nodeId, hubNodeId, nodes, edges, vehicle, true);
        const blockedOnDirect = direct.edgeIds
          .map((eid) => edges.find((e) => e.id === eid))
          .filter((e): e is RoadEdge => Boolean(e && e.status === 'BLOCKED'));
        if (blockedOnDirect.length > 0) {
          blockedShortcutReason = `Bypassed ${blockedOnDirect[0].from}↔${blockedOnDirect[0].to} (${blockedOnDirect[0].hazardReason ?? 'Blocked'})`;
        }
      }

      const totalEta = leg1.etaMinutes + leg2.etaMinutes;
      const combinedSafety = Math.min(leg1.safetyScore, leg2.safetyScore);
      const fullNodeIds =
        leg1.nodeIds.length > 1
          ? [...leg1.nodeIds.slice(0, -1), ...leg2.nodeIds]
          : [...leg2.nodeIds];
      const fullEdgeIds = [...leg1.edgeIds, ...leg2.edgeIds];

      const qtyCoveragePenalty = (order.quantity - allocQty) * 0.45;
      const safetyPenalty = (100 - combinedSafety) * 0.85;
      const score = totalEta + safetyPenalty + qtyCoveragePenalty + (1 - depot.reliability) * 20;

      if (!bestPlan || score < bestPlan.score) {
        bestPlan = {
          depot,
          vehicle,
          allocQty,
          fullNodeIds,
          fullEdgeIds,
          etaMinutes: totalEta,
          safetyScore: combinedSafety,
          score,
          blockedShortcutReason,
        };
      }
    }
  }

  return bestPlan;
}

/**
 * Compares hazard-aware A* routing against unconstrained shortest paths and UAV airlifts
 * for a requested origin/destination pair.
 */
export function computeRouteComparison(
  nodes: MapNode[],
  edges: RoadEdge[],
  vehicles: Vehicle[],
  fromNodeId: string,
  toNodeId: string,
  vehicleId?: string
) {
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
  const safeRoute = findOptimalRoute(fromNodeId, toNodeId, nodes, edges, vehicle, false);
  const directRoute = findOptimalRoute(
    fromNodeId,
    toNodeId,
    nodes,
    edges,
    { ...vehicle, canFly: false },
    true
  );
  const uavProfile =
    vehicles.find((v) => v.canFly) ??
    ({ speedKmh: 125, canFly: true, canTraverseFlood: true } as Vehicle);
  const uavRoute = findOptimalRoute(fromNodeId, toNodeId, nodes, edges, uavProfile, false);
  const blockedOnDirect = directRoute.edgeIds
    .map((eid) => edges.find((e) => e.id === eid))
    .filter((e): e is RoadEdge => Boolean(e && e.status === 'BLOCKED'))
    .map((e) => `${e.from}↔${e.to} (${e.hazardReason ?? 'Blocked'})`);

  return {
    vehicleCallsign: vehicle.callsign,
    vehicleType: vehicle.type,
    fromNodeId,
    toNodeId,
    safeRoute,
    directRoute,
    uavRoute,
    blockedOnDirect,
  };
}
