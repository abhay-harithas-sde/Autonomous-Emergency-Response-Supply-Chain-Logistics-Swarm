import type {
  MapNode,
  ReliefHub,
  RoadEdge,
  SupplierDepot,
  Vehicle,
  WeatherCell,
} from '../types';
import { SCENARIO_GEO_ANCHORS, type ScenarioBlueprint } from './catalog';
import { emptySupplies, makeVehicle } from './helpers';

/** Builds the Metro Grid Flood & Blackout theater blueprint. */
export function buildUrbanGridCollapse(): ScenarioBlueprint {
  const nodes: MapNode[] = [
    { id: 'N-D1', name: 'Metro North Distribution Center', x: 130, y: 110, kind: 'DEPOT', elevationM: 42, status: 'OPERATIONAL' },
    { id: 'N-D2', name: 'Southside Energy & Water Yard', x: 145, y: 520, kind: 'DEPOT', elevationM: 34, status: 'OPERATIONAL' },
    { id: 'N-D3', name: 'Central Bio-Medical Vault', x: 430, y: 295, kind: 'DEPOT', elevationM: 48, status: 'OPERATIONAL' },
    { id: 'N-D4', name: 'Civic Heliport Hub', x: 280, y: 310, kind: 'AIRSTRIP', elevationM: 55, status: 'OPERATIONAL' },

    { id: 'N-J1', name: 'Ring Road NW', x: 325, y: 120, kind: 'JUNCTION', elevationM: 39, status: 'OPERATIONAL' },
    { id: 'N-J2', name: 'Midtown Underpass', x: 560, y: 185, kind: 'JUNCTION', elevationM: 19, status: 'OPERATIONAL' },
    { id: 'N-J3', name: 'Canal Drawbridge', x: 555, y: 425, kind: 'JUNCTION', elevationM: 12, status: 'OPERATIONAL' },
    { id: 'N-J4', name: 'Ring Road SW', x: 345, y: 515, kind: 'JUNCTION', elevationM: 31, status: 'OPERATIONAL' },

    { id: 'N-H1', name: 'Metro General Hospital', x: 745, y: 105, kind: 'HOSPITAL', elevationM: 40, status: 'OPERATIONAL' },
    { id: 'N-H2', name: 'Civic Arena Mega-Shelter', x: 855, y: 270, kind: 'SHELTER', elevationM: 28, status: 'OPERATIONAL' },
    { id: 'N-H3', name: 'Mercy Heart & Dialysis Center', x: 865, y: 465, kind: 'HOSPITAL', elevationM: 22, status: 'OPERATIONAL' },
    { id: 'N-H4', name: 'Riverside School Shelter', x: 675, y: 550, kind: 'SHELTER', elevationM: 18, status: 'OPERATIONAL' },
    { id: 'N-H5', name: 'Station 9 Triage Hub', x: 690, y: 305, kind: 'HOSPITAL', elevationM: 25, status: 'OPERATIONAL' },
  ];

  const edges: RoadEdge[] = [
    { id: 'U-1', from: 'N-D1', to: 'N-J1', distanceKm: 18, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.15, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-2', from: 'N-D1', to: 'N-D4', distanceKm: 24, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.2, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-3', from: 'N-D4', to: 'N-D2', distanceKm: 24, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-4', from: 'N-D2', to: 'N-J4', distanceKm: 19, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.2, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-5', from: 'N-J1', to: 'N-D3', distanceKm: 21, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-6', from: 'N-D4', to: 'N-D3', distanceKm: 15, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.15, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-7', from: 'N-J4', to: 'N-D3', distanceKm: 23, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.3, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-8', from: 'N-J1', to: 'N-J2', distanceKm: 24, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.55, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-9', from: 'N-D3', to: 'N-J2', distanceKm: 18, baseSpeedKmh: 60, roadType: 'ARTERIAL', floodRisk: 0.65, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-10', from: 'N-D3', to: 'N-J3', distanceKm: 19, baseSpeedKmh: 60, roadType: 'BRIDGE', floodRisk: 0.8, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-11', from: 'N-J4', to: 'N-J3', distanceKm: 23, baseSpeedKmh: 70, roadType: 'HIGHWAY', floodRisk: 0.5, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-12', from: 'N-J2', to: 'N-H1', distanceKm: 21, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-13', from: 'N-J2', to: 'N-H5', distanceKm: 18, baseSpeedKmh: 60, roadType: 'ARTERIAL', floodRisk: 0.65, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-14', from: 'N-J3', to: 'N-H5', distanceKm: 18, baseSpeedKmh: 55, roadType: 'BRIDGE', floodRisk: 0.85, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-15', from: 'N-J3', to: 'N-H4', distanceKm: 17, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.45, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-16', from: 'N-H1', to: 'N-H2', distanceKm: 20, baseSpeedKmh: 70, roadType: 'HIGHWAY', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-17', from: 'N-H5', to: 'N-H2', distanceKm: 17, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.4, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-18', from: 'N-H2', to: 'N-H3', distanceKm: 20, baseSpeedKmh: 70, roadType: 'HIGHWAY', floodRisk: 0.3, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-19', from: 'N-H4', to: 'N-H3', distanceKm: 21, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    // Air corridors
    { id: 'U-AIR1', from: 'N-D4', to: 'N-H1', distanceKm: 51, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-AIR2', from: 'N-D4', to: 'N-H5', distanceKm: 41, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'U-AIR3', from: 'N-D4', to: 'N-H3', distanceKm: 61, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
  ];

  const weatherCells: WeatherCell[] = [
    {
      id: 'WX-U1',
      name: 'Supercell Squall Line',
      type: 'STORM_FRONT',
      x: 560,
      y: 310,
      radius: 95,
      vx: 1.8,
      vy: -0.7,
      severity: 4,
      rainfallMmHr: 112,
      windKmh: 118,
      active: true,
    },
  ];

  const depots: SupplierDepot[] = [
    {
      id: 'DEP-1',
      nodeId: 'N-D1',
      name: 'Metro North Distribution Center',
      region: 'North Sector',
      reliability: 0.95,
      online: true,
      coldChainCapable: false,
      inventory: emptySupplies({ CLEAN_WATER: 420, MRE_RATIONS: 500, SHELTER_TARPS: 300, GENERATORS: 22 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-2',
      nodeId: 'N-D2',
      name: 'Southside Energy & Water Yard',
      region: 'South Sector',
      reliability: 0.94,
      online: true,
      coldChainCapable: false,
      inventory: emptySupplies({ GENERATORS: 65, CLEAN_WATER: 360, SHELTER_TARPS: 220, MRE_RATIONS: 200 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-3',
      nodeId: 'N-D3',
      name: 'Central Bio-Medical Vault',
      region: 'Midtown Core',
      reliability: 0.98,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 210, MEDICAL_KITS: 360 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-4',
      nodeId: 'N-D4',
      name: 'Civic Heliport Hub',
      region: 'West Helipad',
      reliability: 0.99,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 100, MEDICAL_KITS: 160, GENERATORS: 18 }),
      reserved: emptySupplies(),
    },
  ];

  const hubs: ReliefHub[] = [
    {
      id: 'HUB-1',
      nodeId: 'N-H1',
      name: 'Metro General Hospital',
      type: 'FIELD_HOSPITAL',
      population: 1800,
      priority: 'CRITICAL',
      needs: emptySupplies({ GENERATORS: 22, COLD_CHAIN_MEDS: 55, MEDICAL_KITS: 95 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 2.2,
    },
    {
      id: 'HUB-2',
      nodeId: 'N-H2',
      name: 'Civic Arena Mega-Shelter',
      type: 'EVAC_SHELTER',
      population: 4800,
      priority: 'CRITICAL',
      needs: emptySupplies({ CLEAN_WATER: 240, MRE_RATIONS: 280, GENERATORS: 18, SHELTER_TARPS: 150 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 3.8,
    },
    {
      id: 'HUB-3',
      nodeId: 'N-H3',
      name: 'Mercy Heart & Dialysis Center',
      type: 'FIELD_HOSPITAL',
      population: 1100,
      priority: 'CRITICAL',
      needs: emptySupplies({ GENERATORS: 20, CLEAN_WATER: 120, COLD_CHAIN_MEDS: 60 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 2.6,
    },
    {
      id: 'HUB-4',
      nodeId: 'N-H4',
      name: 'Riverside School Shelter',
      type: 'EVAC_SHELTER',
      population: 2100,
      priority: 'HIGH',
      needs: emptySupplies({ MRE_RATIONS: 160, CLEAN_WATER: 130, SHELTER_TARPS: 100 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 6.4,
    },
    {
      id: 'HUB-5',
      nodeId: 'N-H5',
      name: 'Station 9 Triage Hub',
      type: 'TRIAGE_CENTER',
      population: 790,
      priority: 'HIGH',
      needs: emptySupplies({ MEDICAL_KITS: 90, COLD_CHAIN_MEDS: 40, CLEAN_WATER: 80 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 4.5,
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const vehicles: Vehicle[] = [
    makeVehicle('VEH-1', 'GRID-01', 'HEAVY_TRUCK', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-2', 'GRID-02', 'HEAVY_TRUCK', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-3', 'GRID-03', 'HEAVY_TRUCK', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-4', 'PULSE-01', 'REEFER_VAN', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-5', 'PULSE-02', 'REEFER_VAN', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-6', 'HYDRO-01', 'AMPHIBIOUS_CRAFT', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-7', 'VORTEX-UAV1', 'CARGO_UAV', 'DEP-4', nodeMap.get('N-D4')!),
    makeVehicle('VEH-8', 'VORTEX-UAV2', 'CARGO_UAV', 'DEP-4', nodeMap.get('N-D4')!),
  ];

  return {
    id: 'urban-grid-collapse',
    name: 'Metro Grid Blackout // Cascading Storm',
    geoAnchor: SCENARIO_GEO_ANCHORS['urban-grid-collapse'],
    nodes,
    edges,
    weatherCells,
    depots,
    hubs,
    vehicles,
  };
}

