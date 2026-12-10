import type { MapNode, SupplyType, Vehicle } from '../types';

/** Creates a zero-initialized inventory/need map with optional overrides. */
export function emptySupplies(overrides: Partial<Record<SupplyType, number>> = {}): Record<SupplyType, number> {
  return {
    MEDICAL_KITS: 0,
    CLEAN_WATER: 0,
    MRE_RATIONS: 0,
    GENERATORS: 0,
    COLD_CHAIN_MEDS: 0,
    SHELTER_TARPS: 0,
    ...overrides,
  };
}

/** Instantiates a fleet vehicle at its home depot node using standardized class specs. */
export function makeVehicle(
  id: string,
  callsign: string,
  type: Vehicle['type'],
  homeDepotId: string,
  node: MapNode
): Vehicle {
  const specs: Record<
    Vehicle['type'],
    { capacity: number; speed: number; coldChain: boolean; flood: boolean; fly: boolean }
  > = {
    HEAVY_TRUCK: { capacity: 120, speed: 62, coldChain: false, flood: false, fly: false },
    REEFER_VAN: { capacity: 70, speed: 74, coldChain: true, flood: false, fly: false },
    AMPHIBIOUS_CRAFT: { capacity: 85, speed: 46, coldChain: false, flood: true, fly: false },
    CARGO_UAV: { capacity: 32, speed: 125, coldChain: true, flood: true, fly: true },
  };
  const s = specs[type];
  return {
    id,
    callsign,
    type,
    homeDepotId,
    currentNodeId: node.id,
    x: node.x,
    y: node.y,
    headingDeg: 0,
    status: 'IDLE',
    capacityUnits: s.capacity,
    speedKmh: s.speed,
    fuelPct: 96,
    coldChain: s.coldChain,
    canTraverseFlood: s.flood,
    canFly: s.fly,
    routeNodeIds: [],
    routeEdgeIds: [],
    routeIndex: 0,
    edgeProgress: 0,
    cargo: [],
    totalDeliveries: 0,
    distanceTraveledKm: 0,
  };
}
