import { describe, expect, it } from 'vitest';
import type { MapNode, RoadEdge, Vehicle } from '../shared/types';
import { canVehicleUseEdge, findOptimalRoute } from '../server/engine/pathfinder';

const TEST_NODES: MapNode[] = [
  { id: 'A', name: 'Depot Alpha', x: 100, y: 100, kind: 'DEPOT', elevationM: 40, status: 'OPERATIONAL' },
  { id: 'B', name: 'Lowland Bridge', x: 250, y: 100, kind: 'JUNCTION', elevationM: 12, status: 'OPERATIONAL' },
  { id: 'C', name: 'Highland Ridge', x: 250, y: 240, kind: 'JUNCTION', elevationM: 120, status: 'OPERATIONAL' },
  { id: 'D', name: 'Hospital Hub', x: 420, y: 100, kind: 'HUB', elevationM: 60, status: 'OPERATIONAL' },
  { id: 'Z', name: 'Disconnected Island', x: 700, y: 500, kind: 'HUB', elevationM: 8, status: 'ISOLATED' },
];

function makeBaseEdges(): RoadEdge[] {
  return [
    {
      id: 'E-AB',
      from: 'A',
      to: 'B',
      distanceKm: 12,
      baseSpeedKmh: 60,
      roadType: 'HIGHWAY',
      floodRisk: 0.2,
      elevationM: 30,
      status: 'OPEN',
      trafficFactor: 1,
    },
    {
      id: 'E-BD',
      from: 'B',
      to: 'D',
      distanceKm: 14,
      baseSpeedKmh: 55,
      roadType: 'BRIDGE',
      floodRisk: 0.85,
      elevationM: 10,
      status: 'OPEN',
      trafficFactor: 1,
    },
    {
      id: 'E-AC',
      from: 'A',
      to: 'C',
      distanceKm: 20,
      baseSpeedKmh: 50,
      roadType: 'ARTERY',
      floodRisk: 0.1,
      elevationM: 90,
      status: 'OPEN',
      trafficFactor: 1,
    },
    {
      id: 'E-CD',
      from: 'C',
      to: 'D',
      distanceKm: 22,
      baseSpeedKmh: 50,
      roadType: 'ARTERY',
      floodRisk: 0.1,
      elevationM: 95,
      status: 'OPEN',
      trafficFactor: 1,
    },
    {
      id: 'E-AIR',
      from: 'A',
      to: 'D',
      distanceKm: 18,
      baseSpeedKmh: 125,
      roadType: 'AIR_CORRIDOR',
      floodRisk: 0,
      elevationM: 400,
      status: 'OPEN',
      trafficFactor: 1,
    },
  ];
}

const TRUCK: Pick<Vehicle, 'speedKmh' | 'canFly' | 'canTraverseFlood'> = {
  speedKmh: 62,
  canFly: false,
  canTraverseFlood: false,
};

const AMPHIB: Pick<Vehicle, 'speedKmh' | 'canFly' | 'canTraverseFlood'> = {
  speedKmh: 46,
  canFly: false,
  canTraverseFlood: true,
};

const UAV: Pick<Vehicle, 'speedKmh' | 'canFly' | 'canTraverseFlood'> = {
  speedKmh: 125,
  canFly: true,
  canTraverseFlood: true,
};

describe('Hazard-Aware A* Pathfinder', () => {
  it('routes ground trucks via highland detour when bridge corridor is flood-blocked', () => {
    const edges = makeBaseEdges();
    edges[1].status = 'BLOCKED';
    edges[1].hazardReason = 'Flooded Bridge (95mm/hr)';

    const safe = findOptimalRoute('A', 'D', TEST_NODES, edges, TRUCK, false);
    expect(safe.reachable).toBe(true);
    expect(safe.nodeIds).toEqual(['A', 'C', 'D']);
    expect(safe.edgeIds).toEqual(['E-AC', 'E-CD']);

    const unconstrained = findOptimalRoute('A', 'D', TEST_NODES, edges, TRUCK, true);
    expect(unconstrained.reachable).toBe(true);
    expect(unconstrained.nodeIds).toEqual(['A', 'B', 'D']);
  });

  it('permits amphibious vehicles on weather-flooded links unless manually collapsed', () => {
    const edges = makeBaseEdges();
    edges[1].status = 'BLOCKED';
    edges[1].hazardReason = 'Flooded Bridge (95mm/hr)';
    expect(canVehicleUseEdge(edges[1], AMPHIB)).toBe(true);
    expect(canVehicleUseEdge(edges[1], TRUCK)).toBe(false);

    edges[1].manuallyBlocked = true;
    edges[1].hazardReason = 'Manual Bridge Collapse';
    expect(canVehicleUseEdge(edges[1], AMPHIB)).toBe(false);
  });

  it('routes Cargo UAVs over air corridors directly across blocked ground corridors', () => {
    const edges = makeBaseEdges();
    edges[1].status = 'BLOCKED';
    edges[3].status = 'BLOCKED';

    const air = findOptimalRoute('A', 'D', TEST_NODES, edges, UAV, false);
    expect(air.reachable).toBe(true);
    expect(air.nodeIds).toEqual(['A', 'D']);
    expect(air.edgeIds).toEqual(['E-AIR']);
    expect(air.safetyScore).toBe(100);
  });

  it('returns unreachable cleanly for isolated nodes without crashing', () => {
    const edges = makeBaseEdges();
    const res = findOptimalRoute('A', 'Z', TEST_NODES, edges, TRUCK, false);
    expect(res.reachable).toBe(false);
    expect(res.nodeIds).toEqual([]);
    expect(res.edgeIds).toEqual([]);
  });
});
