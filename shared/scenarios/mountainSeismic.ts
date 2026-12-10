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

/** Builds the Himalayan Ridge Seismic Collapse theater blueprint. */
export function buildMountainSeismic(): ScenarioBlueprint {
  const nodes: MapNode[] = [
    { id: 'N-D1', name: 'Valley Rail & Supply Terminal', x: 105, y: 310, kind: 'DEPOT', elevationM: 420, status: 'OPERATIONAL' },
    { id: 'N-D2', name: 'West Basin Medical Depot', x: 165, y: 525, kind: 'DEPOT', elevationM: 380, status: 'OPERATIONAL' },
    { id: 'N-D3', name: 'Northern Helipad & Depot', x: 250, y: 95, kind: 'AIRSTRIP', elevationM: 760, status: 'OPERATIONAL' },

    { id: 'N-J1', name: 'Gorge Tunnel West', x: 320, y: 295, kind: 'JUNCTION', elevationM: 610, status: 'OPERATIONAL' },
    { id: 'N-J2', name: 'Timberline Switchback', x: 465, y: 120, kind: 'JUNCTION', elevationM: 1240, status: 'OPERATIONAL' },
    { id: 'N-J3', name: 'Granite Pass Bridge', x: 520, y: 315, kind: 'JUNCTION', elevationM: 980, status: 'OPERATIONAL' },
    { id: 'N-J4', name: 'South Canyon Fork', x: 430, y: 515, kind: 'JUNCTION', elevationM: 540, status: 'OPERATIONAL' },
    { id: 'N-J5', name: 'East Ridge Overlook', x: 705, y: 210, kind: 'JUNCTION', elevationM: 1410, status: 'OPERATIONAL' },

    { id: 'N-H1', name: 'Summit Alpine Clinic', x: 645, y: 85, kind: 'HOSPITAL', elevationM: 1650, status: 'OPERATIONAL' },
    { id: 'N-H2', name: 'Crestview Trauma Hospital', x: 875, y: 195, kind: 'HOSPITAL', elevationM: 1320, status: 'OPERATIONAL' },
    { id: 'N-H3', name: 'Silvercreek Evac Camp', x: 730, y: 405, kind: 'SHELTER', elevationM: 890, status: 'OPERATIONAL' },
    { id: 'N-H4', name: 'Foothills Relief Shelter', x: 885, y: 495, kind: 'SHELTER', elevationM: 620, status: 'OPERATIONAL' },
    { id: 'N-H5', name: 'Quarry Triage Outpost', x: 585, y: 545, kind: 'TRIAGE_CENTER' as unknown as MapNode['kind'], elevationM: 670, status: 'OPERATIONAL' },
  ];
  // Fix kind to valid NodeKind
  nodes[nodes.length - 1].kind = 'HOSPITAL';

  const edges: RoadEdge[] = [
    { id: 'M-1', from: 'N-D1', to: 'N-D3', distanceKm: 28, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.15, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-2', from: 'N-D1', to: 'N-J1', distanceKm: 25, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-3', from: 'N-D1', to: 'N-D2', distanceKm: 26, baseSpeedKmh: 75, roadType: 'ARTERIAL', floodRisk: 0.1, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-4', from: 'N-D2', to: 'N-J4', distanceKm: 31, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.2, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-5', from: 'N-D3', to: 'N-J2', distanceKm: 27, baseSpeedKmh: 60, roadType: 'MOUNTAIN_PASS', floodRisk: 0.45, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-6', from: 'N-J1', to: 'N-J2', distanceKm: 29, baseSpeedKmh: 55, roadType: 'MOUNTAIN_PASS', floodRisk: 0.6, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-7', from: 'N-J1', to: 'N-J3', distanceKm: 24, baseSpeedKmh: 65, roadType: 'BRIDGE', floodRisk: 0.85, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-8', from: 'N-J1', to: 'N-J4', distanceKm: 28, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-9', from: 'N-J2', to: 'N-H1', distanceKm: 22, baseSpeedKmh: 55, roadType: 'MOUNTAIN_PASS', floodRisk: 0.5, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-10', from: 'N-J2', to: 'N-J5', distanceKm: 30, baseSpeedKmh: 60, roadType: 'MOUNTAIN_PASS', floodRisk: 0.4, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-11', from: 'N-J3', to: 'N-J5', distanceKm: 26, baseSpeedKmh: 55, roadType: 'MOUNTAIN_PASS', floodRisk: 0.75, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-12', from: 'N-J3', to: 'N-H3', distanceKm: 27, baseSpeedKmh: 60, roadType: 'BRIDGE', floodRisk: 0.7, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-13', from: 'N-J4', to: 'N-H5', distanceKm: 20, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.3, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-14', from: 'N-H5', to: 'N-H3', distanceKm: 25, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-15', from: 'N-H5', to: 'N-H4', distanceKm: 34, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-16', from: 'N-H3', to: 'N-H4', distanceKm: 22, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.3, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-17', from: 'N-J5', to: 'N-H2', distanceKm: 21, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-18', from: 'N-H1', to: 'N-H2', distanceKm: 31, baseSpeedKmh: 55, roadType: 'MOUNTAIN_PASS', floodRisk: 0.55, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-19', from: 'N-H3', to: 'N-H2', distanceKm: 30, baseSpeedKmh: 60, roadType: 'ARTERIAL', floodRisk: 0.4, status: 'OPEN', trafficFactor: 1.0 },
    // Air corridors
    { id: 'M-AIR1', from: 'N-D3', to: 'N-H1', distanceKm: 48, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-AIR2', from: 'N-D3', to: 'N-H2', distanceKm: 75, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'M-AIR3', from: 'N-D3', to: 'N-H3', distanceKm: 66, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
  ];

  const weatherCells: WeatherCell[] = [
    {
      id: 'WX-M1',
      name: 'Granite Gorge Landslide Zone',
      type: 'LANDSLIDE_ZONE',
      x: 470,
      y: 280,
      radius: 95,
      vx: 1.1,
      vy: 0.9,
      severity: 5,
      rainfallMmHr: 65,
      windKmh: 55,
      active: true,
    },
    {
      id: 'WX-M2',
      name: 'Ridge Aftershock & Blizzard Cell',
      type: 'AFTERSHOCK_ZONE',
      x: 685,
      y: 165,
      radius: 75,
      vx: 1.3,
      vy: 1.2,
      severity: 4,
      rainfallMmHr: 42,
      windKmh: 88,
      active: true,
    },
  ];

  const depots: SupplierDepot[] = [
    {
      id: 'DEP-1',
      nodeId: 'N-D1',
      name: 'Valley Rail & Supply Terminal',
      region: 'Lower Valley',
      reliability: 0.95,
      online: true,
      coldChainCapable: false,
      inventory: emptySupplies({ CLEAN_WATER: 450, MRE_RATIONS: 420, GENERATORS: 50, SHELTER_TARPS: 350, MEDICAL_KITS: 160 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-2',
      nodeId: 'N-D2',
      name: 'West Basin Medical Depot',
      region: 'West Basin',
      reliability: 0.97,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 200, MEDICAL_KITS: 320, CLEAN_WATER: 180, SHELTER_TARPS: 150 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-3',
      nodeId: 'N-D3',
      name: 'Northern Helipad & Depot',
      region: 'Alpine Airfield',
      reliability: 0.99,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 120, MEDICAL_KITS: 210, MRE_RATIONS: 240, GENERATORS: 30, CLEAN_WATER: 180 }),
      reserved: emptySupplies(),
    },
  ];

  const hubs: ReliefHub[] = [
    {
      id: 'HUB-1',
      nodeId: 'N-H1',
      name: 'Summit Alpine Clinic',
      type: 'FIELD_HOSPITAL',
      population: 740,
      priority: 'CRITICAL',
      needs: emptySupplies({ COLD_CHAIN_MEDS: 45, MEDICAL_KITS: 85, GENERATORS: 12 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 2.5,
    },
    {
      id: 'HUB-2',
      nodeId: 'N-H2',
      name: 'Crestview Trauma Hospital',
      type: 'FIELD_HOSPITAL',
      population: 1320,
      priority: 'CRITICAL',
      needs: emptySupplies({ MEDICAL_KITS: 110, COLD_CHAIN_MEDS: 55, CLEAN_WATER: 100 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 3.2,
    },
    {
      id: 'HUB-3',
      nodeId: 'N-H3',
      name: 'Silvercreek Evac Camp',
      type: 'EVAC_SHELTER',
      population: 2600,
      priority: 'HIGH',
      needs: emptySupplies({ SHELTER_TARPS: 140, MRE_RATIONS: 180, CLEAN_WATER: 150, GENERATORS: 14 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 5.5,
    },
    {
      id: 'HUB-4',
      nodeId: 'N-H4',
      name: 'Foothills Relief Shelter',
      type: 'EVAC_SHELTER',
      population: 1900,
      priority: 'HIGH',
      needs: emptySupplies({ CLEAN_WATER: 130, MRE_RATIONS: 150, SHELTER_TARPS: 90 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 6.8,
    },
    {
      id: 'HUB-5',
      nodeId: 'N-H5',
      name: 'Quarry Triage Outpost',
      type: 'TRIAGE_CENTER',
      population: 540,
      priority: 'MODERATE',
      needs: emptySupplies({ MEDICAL_KITS: 60, CLEAN_WATER: 70 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 9.0,
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const vehicles: Vehicle[] = [
    makeVehicle('VEH-1', 'SHERPA-01', 'HEAVY_TRUCK', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-2', 'SHERPA-02', 'HEAVY_TRUCK', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-3', 'CRYO-01', 'REEFER_VAN', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-4', 'CRYO-02', 'REEFER_VAN', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-5', 'EAGLE-UAV1', 'CARGO_UAV', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-6', 'EAGLE-UAV2', 'CARGO_UAV', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-7', 'EAGLE-UAV3', 'CARGO_UAV', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-8', 'SHERPA-03', 'HEAVY_TRUCK', 'DEP-3', nodeMap.get('N-D3')!),
  ];

  return {
    id: 'mountain-seismic',
    name: 'Alpine Fault 7.2 // Landslide Corridor',
    geoAnchor: SCENARIO_GEO_ANCHORS['mountain-seismic'],
    nodes,
    edges,
    weatherCells,
    depots,
    hubs,
    vehicles,
  };
}

