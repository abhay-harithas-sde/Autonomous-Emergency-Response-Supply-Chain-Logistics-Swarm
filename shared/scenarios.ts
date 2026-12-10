import {
  GeoAnchor,
  MapNode,
  RoadEdge,
  WeatherCell,
  SupplierDepot,
  ReliefHub,
  Vehicle,
  ScenarioId,
  ScenarioMeta,
  SupplyType,
} from './types';

export const SCENARIO_GEO_ANCHORS: Record<ScenarioId, GeoAnchor> = {
  'coastal-cyclone': {
    lat: 12.92,
    lng: 79.92,
    latSpan: 0.72,
    lngSpan: 1.05,
    zoom: 10,
    regionLabel: 'Coromandel Delta • Tamil Nadu Coast, IN',
  },
  'mountain-seismic': {
    lat: 30.38,
    lng: 79.05,
    latSpan: 0.65,
    lngSpan: 0.98,
    zoom: 10,
    regionLabel: 'Garhwal Himalayan Corridor • Uttarakhand, IN',
  },
  'urban-grid-collapse': {
    lat: 19.09,
    lng: 72.92,
    latSpan: 0.36,
    lngSpan: 0.52,
    zoom: 11,
    regionLabel: 'Mumbai Metropolitan Basin • Maharashtra, IN',
  },
  'river-dam-breach': {
    lat: 10.85,
    lng: 78.68,
    latSpan: 0.68,
    lngSpan: 1.02,
    zoom: 10,
    regionLabel: 'Kaveri River Basin • Tiruchirappalli, IN',
  },
};

export function xyToLatLng(x: number, y: number, anchor: GeoAnchor): [number, number] {
  const lat = anchor.lat + (0.5 - y / 640) * anchor.latSpan;
  const lng = anchor.lng + (x / 1000 - 0.5) * anchor.lngSpan;
  return [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
}

export const SCENARIO_CATALOG: ScenarioMeta[] = [
  {
    id: 'coastal-cyclone',
    name: 'Cyclone Vayu // Delta Flash Flood',
    subtitle: 'Coastal Region • Cat-4 Storm Surge & Bridge Washouts',
    severityBadge: 'DEFCON-2 FLOOD',
    regionLabel: 'Coromandel Delta (12.92°N, 79.92°E)',
    threatScore: 92,
    assetsSummary: '4 Depots • 6 Hubs • 9 Assets (incl. 2 Amphibious, 2 UAV)',
    highlights: ['Bridge Washout Detours', 'Cold-Chain Insulin Priority', 'Amphibious & Air Corridors'],
    description:
      'Rapid coastal flooding has inundated low-lying causeways and threatened coastal field hospitals. Amphibious craft, cargo UAVs, and highland highway detours must sustain cold-chain insulin and potable water deliveries.',
  },
  {
    id: 'mountain-seismic',
    name: 'Alpine Fault 7.2 // Landslide Corridor',
    subtitle: 'Mountain Valley • Severed Passes & Cold-Chain Emergency',
    severityBadge: 'SEISMIC CRITICAL',
    regionLabel: 'Garhwal Himalaya (30.38°N, 79.05°E)',
    threatScore: 89,
    assetsSummary: '3 Depots • 5 Hubs • 8 Assets (incl. 3 High-Altitude UAV)',
    highlights: ['Rockslide Pass Avoidance', 'Alpine Helipad Relays', 'Trauma & Plasma Triage'],
    description:
      'Major seismic aftershocks have triggered rockslides across primary mountain passes. Multi-supplier split sourcing and air-corridor UAV relays must bypass blocked tunnels before trauma centers deplete.',
  },
  {
    id: 'urban-grid-collapse',
    name: 'Metro Grid Blackout // Cascading Storm',
    subtitle: 'Metropolitan Basin • Power Outages & Multi-Depot Shortages',
    severityBadge: 'GRID EMERGENCY',
    regionLabel: 'Metro Basin (19.09°N, 72.92°E)',
    threatScore: 86,
    assetsSummary: '4 Depots • 5 Hubs • 8 Assets (incl. 3 Heavy Generator Haulers)',
    highlights: ['Substation Generator Ops', 'Mega-Shelter Water Logistics', 'Squall-Line Rerouting'],
    description:
      'Severe convective storms and substation failures have triggered regional power loss and fuel bottlenecks across dense evacuation shelters. Swarm agents must balance generator allocation and storm-front rerouting.',
  },
  {
    id: 'river-dam-breach',
    name: 'Kaveri Reservoir Breach // River Surge',
    subtitle: 'River Basin • Spillway Overflow & Multi-Island Triage',
    severityBadge: 'HYDRO CRITICAL',
    regionLabel: 'Kaveri Basin (10.85°N, 78.68°E)',
    threatScore: 94,
    assetsSummary: '4 Depots • 5 Hubs • 9 Assets (incl. 3 Amphibious, 2 UAV)',
    highlights: ['Multi-River Crossing Detours', 'Amphibious Island Relief', 'Split-Depot Medical Sourcing'],
    description:
      'Emergency spillway release has flooded riverine islands and severed lowland crossings. Amphibious rescue craft, UAV air-bridges, and northern ridge routes must keep island clinics supplied.',
  },
];

export interface ScenarioBlueprint {
  id: ScenarioId;
  name: string;
  geoAnchor: GeoAnchor;
  nodes: MapNode[];
  edges: RoadEdge[];
  weatherCells: WeatherCell[];
  depots: SupplierDepot[];
  hubs: ReliefHub[];
  vehicles: Vehicle[];
}

function emptySupplies(overrides: Partial<Record<SupplyType, number>> = {}): Record<SupplyType, number> {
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

function makeVehicle(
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

export function buildScenario(id: ScenarioId): ScenarioBlueprint {
  if (id === 'mountain-seismic') {
    return buildMountainSeismic();
  }
  if (id === 'urban-grid-collapse') {
    return buildUrbanGridCollapse();
  }
  if (id === 'river-dam-breach') {
    return buildRiverDamBreach();
  }
  return buildCoastalCyclone();
}

function buildCoastalCyclone(): ScenarioBlueprint {
  const nodes: MapNode[] = [
    { id: 'N-D1', name: 'Northgate Logistics Hub', x: 110, y: 110, kind: 'DEPOT', elevationM: 84, status: 'OPERATIONAL' },
    { id: 'N-D2', name: 'Westfield Pharma & Cold Depot', x: 120, y: 470, kind: 'DEPOT', elevationM: 52, status: 'OPERATIONAL' },
    { id: 'N-D3', name: 'Highland Reserve Warehouse', x: 460, y: 75, kind: 'DEPOT', elevationM: 112, status: 'OPERATIONAL' },
    { id: 'N-D4', name: 'Airbase Bravo Logistics', x: 280, y: 270, kind: 'AIRSTRIP', elevationM: 68, status: 'OPERATIONAL' },

    { id: 'N-J1', name: 'Oakridge Interchange', x: 295, y: 120, kind: 'JUNCTION', elevationM: 76, status: 'OPERATIONAL' },
    { id: 'N-J2', name: 'Midway Causeway Junction', x: 475, y: 265, kind: 'JUNCTION', elevationM: 18, status: 'OPERATIONAL' },
    { id: 'N-J3', name: 'Riverbend Bridgehead', x: 340, y: 475, kind: 'JUNCTION', elevationM: 14, status: 'OPERATIONAL' },
    { id: 'N-J4', name: 'Pinecrest Ridge Pass', x: 660, y: 120, kind: 'JUNCTION', elevationM: 95, status: 'OPERATIONAL' },
    { id: 'N-J5', name: 'Southport Overpass', x: 645, y: 460, kind: 'JUNCTION', elevationM: 24, status: 'OPERATIONAL' },

    { id: 'N-H1', name: 'St. Jude Coastal Hospital', x: 865, y: 170, kind: 'HOSPITAL', elevationM: 19, status: 'OPERATIONAL' },
    { id: 'N-H2', name: 'Bayview Evacuation Dome', x: 765, y: 315, kind: 'SHELTER', elevationM: 11, status: 'OPERATIONAL' },
    { id: 'N-H3', name: 'Harborview Trauma Center', x: 880, y: 445, kind: 'HOSPITAL', elevationM: 9, status: 'OPERATIONAL' },
    { id: 'N-H4', name: 'Eastside Community Shelter', x: 530, y: 555, kind: 'SHELTER', elevationM: 21, status: 'OPERATIONAL' },
    { id: 'N-H5', name: 'Delta Marsh Triage Post', x: 615, y: 310, kind: 'HOSPITAL', elevationM: 7, status: 'OPERATIONAL' },
    { id: 'N-H6', name: 'Northshore Relief Camp', x: 825, y: 70, kind: 'SHELTER', elevationM: 38, status: 'OPERATIONAL' },
  ];

  const edges: RoadEdge[] = [
    { id: 'E-1', from: 'N-D1', to: 'N-J1', distanceKm: 22, baseSpeedKmh: 85, roadType: 'HIGHWAY', floodRisk: 0.1, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-2', from: 'N-D1', to: 'N-D4', distanceKm: 28, baseSpeedKmh: 75, roadType: 'ARTERIAL', floodRisk: 0.15, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-3', from: 'N-D2', to: 'N-D4', distanceKm: 29, baseSpeedKmh: 75, roadType: 'ARTERIAL', floodRisk: 0.2, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-4', from: 'N-D2', to: 'N-J3', distanceKm: 26, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-5', from: 'N-J1', to: 'N-D3', distanceKm: 21, baseSpeedKmh: 85, roadType: 'HIGHWAY', floodRisk: 0.05, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-6', from: 'N-J1', to: 'N-D4', distanceKm: 18, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.12, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-7', from: 'N-D3', to: 'N-J4', distanceKm: 25, baseSpeedKmh: 85, roadType: 'HIGHWAY', floodRisk: 0.08, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-8', from: 'N-D3', to: 'N-J2', distanceKm: 23, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.45, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-9', from: 'N-D4', to: 'N-J2', distanceKm: 24, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.5, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-10', from: 'N-D4', to: 'N-J3', distanceKm: 25, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.4, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-11', from: 'N-J2', to: 'N-H5', distanceKm: 19, baseSpeedKmh: 55, roadType: 'BRIDGE', floodRisk: 0.85, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-12', from: 'N-J2', to: 'N-J4', distanceKm: 28, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-13', from: 'N-J3', to: 'N-H4', distanceKm: 24, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.45, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-14', from: 'N-J3', to: 'N-J5', distanceKm: 34, baseSpeedKmh: 75, roadType: 'BRIDGE', floodRisk: 0.75, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-15', from: 'N-J4', to: 'N-H6', distanceKm: 20, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.15, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-16', from: 'N-J4', to: 'N-H1', distanceKm: 26, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.3, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-17', from: 'N-H6', to: 'N-H1', distanceKm: 14, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-18', from: 'N-H5', to: 'N-H2', distanceKm: 18, baseSpeedKmh: 55, roadType: 'BRIDGE', floodRisk: 0.8, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-19', from: 'N-H5', to: 'N-J5', distanceKm: 20, baseSpeedKmh: 60, roadType: 'ARTERIAL', floodRisk: 0.65, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-20', from: 'N-H4', to: 'N-J5', distanceKm: 18, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-21', from: 'N-J5', to: 'N-H2', distanceKm: 22, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.5, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-22', from: 'N-J5', to: 'N-H3', distanceKm: 28, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.45, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-23', from: 'N-H1', to: 'N-H2', distanceKm: 20, baseSpeedKmh: 60, roadType: 'ARTERIAL', floodRisk: 0.55, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-24', from: 'N-H2', to: 'N-H3', distanceKm: 21, baseSpeedKmh: 55, roadType: 'BRIDGE', floodRisk: 0.78, status: 'OPEN', trafficFactor: 1.0 },
    // Air corridors for Cargo UAVs
    { id: 'E-AIR1', from: 'N-D4', to: 'N-H5', distanceKm: 36, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-AIR2', from: 'N-D4', to: 'N-H1', distanceKm: 62, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-AIR3', from: 'N-H5', to: 'N-H3', distanceKm: 32, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'E-AIR4', from: 'N-D4', to: 'N-H2', distanceKm: 52, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
  ];

  const weatherCells: WeatherCell[] = [
    {
      id: 'WX-1',
      name: 'Cyclone Vayu Eye-Wall',
      type: 'CYCLONE_CELL',
      x: 590,
      y: 330,
      radius: 105,
      vx: 2.2,
      vy: -1.1,
      severity: 5,
      rainfallMmHr: 145,
      windKmh: 165,
      active: true,
    },
    {
      id: 'WX-2',
      name: 'Delta Surge Basin',
      type: 'FLASH_FLOOD',
      x: 470,
      y: 440,
      radius: 82,
      vx: 1.4,
      vy: 0.5,
      severity: 4,
      rainfallMmHr: 98,
      windKmh: 75,
      active: true,
    },
  ];

  const depots: SupplierDepot[] = [
    {
      id: 'DEP-1',
      nodeId: 'N-D1',
      name: 'Northgate Logistics Hub',
      region: 'Northern Highlands',
      reliability: 0.96,
      online: true,
      coldChainCapable: false,
      inventory: emptySupplies({ CLEAN_WATER: 420, MRE_RATIONS: 500, GENERATORS: 45, SHELTER_TARPS: 320, MEDICAL_KITS: 140 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-2',
      nodeId: 'N-D2',
      name: 'Westfield Pharma & Cold Depot',
      region: 'Western Valley',
      reliability: 0.98,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 180, MEDICAL_KITS: 340, CLEAN_WATER: 180, MRE_RATIONS: 160 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-3',
      nodeId: 'N-D3',
      name: 'Highland Reserve Warehouse',
      region: 'Ridge Corridor',
      reliability: 0.94,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ CLEAN_WATER: 300, MRE_RATIONS: 350, GENERATORS: 55, SHELTER_TARPS: 280, COLD_CHAIN_MEDS: 95, MEDICAL_KITS: 180 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-4',
      nodeId: 'N-D4',
      name: 'Airbase Bravo Logistics',
      region: 'Central Airstrip',
      reliability: 0.99,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 130, MEDICAL_KITS: 220, CLEAN_WATER: 150, GENERATORS: 28, MRE_RATIONS: 190 }),
      reserved: emptySupplies(),
    },
  ];

  const hubs: ReliefHub[] = [
    {
      id: 'HUB-1',
      nodeId: 'N-H1',
      name: 'St. Jude Coastal Hospital',
      type: 'FIELD_HOSPITAL',
      population: 1450,
      priority: 'CRITICAL',
      needs: emptySupplies({ COLD_CHAIN_MEDS: 50, MEDICAL_KITS: 95, GENERATORS: 14, CLEAN_WATER: 90 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 3.5,
    },
    {
      id: 'HUB-2',
      nodeId: 'N-H2',
      name: 'Bayview Evacuation Dome',
      type: 'EVAC_SHELTER',
      population: 3800,
      priority: 'CRITICAL',
      needs: emptySupplies({ CLEAN_WATER: 180, MRE_RATIONS: 220, SHELTER_TARPS: 120, MEDICAL_KITS: 65 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 4.2,
    },
    {
      id: 'HUB-3',
      nodeId: 'N-H3',
      name: 'Harborview Trauma Center',
      type: 'FIELD_HOSPITAL',
      population: 920,
      priority: 'CRITICAL',
      needs: emptySupplies({ COLD_CHAIN_MEDS: 60, MEDICAL_KITS: 110, GENERATORS: 16 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 2.8,
    },
    {
      id: 'HUB-4',
      nodeId: 'N-H4',
      name: 'Eastside Community Shelter',
      type: 'EVAC_SHELTER',
      population: 2100,
      priority: 'HIGH',
      needs: emptySupplies({ CLEAN_WATER: 110, MRE_RATIONS: 140, SHELTER_TARPS: 95 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 7.5,
    },
    {
      id: 'HUB-5',
      nodeId: 'N-H5',
      name: 'Delta Marsh Triage Post',
      type: 'TRIAGE_CENTER',
      population: 680,
      priority: 'CRITICAL',
      needs: emptySupplies({ MEDICAL_KITS: 75, COLD_CHAIN_MEDS: 35, CLEAN_WATER: 60 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 3.0,
    },
    {
      id: 'HUB-6',
      nodeId: 'N-H6',
      name: 'Northshore Relief Camp',
      type: 'EVAC_SHELTER',
      population: 1650,
      priority: 'MODERATE',
      needs: emptySupplies({ MRE_RATIONS: 130, SHELTER_TARPS: 80, GENERATORS: 10 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 11.0,
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const vehicles: Vehicle[] = [
    makeVehicle('VEH-1', 'TITAN-01', 'HEAVY_TRUCK', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-2', 'TITAN-02', 'HEAVY_TRUCK', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-3', 'FROST-01', 'REEFER_VAN', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-4', 'FROST-02', 'REEFER_VAN', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-5', 'AMPHIB-01', 'AMPHIBIOUS_CRAFT', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-6', 'AMPHIB-02', 'AMPHIBIOUS_CRAFT', 'DEP-4', nodeMap.get('N-D4')!),
    makeVehicle('VEH-7', 'HAWK-UAV1', 'CARGO_UAV', 'DEP-4', nodeMap.get('N-D4')!),
    makeVehicle('VEH-8', 'HAWK-UAV2', 'CARGO_UAV', 'DEP-4', nodeMap.get('N-D4')!),
    makeVehicle('VEH-9', 'TITAN-03', 'HEAVY_TRUCK', 'DEP-3', nodeMap.get('N-D3')!),
  ];

  return {
    id: 'coastal-cyclone',
    name: 'Cyclone Vayu // Delta Flash Flood',
    geoAnchor: SCENARIO_GEO_ANCHORS['coastal-cyclone'],
    nodes,
    edges,
    weatherCells,
    depots,
    hubs,
    vehicles,
  };
}

function buildMountainSeismic(): ScenarioBlueprint {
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

function buildUrbanGridCollapse(): ScenarioBlueprint {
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

function buildRiverDamBreach(): ScenarioBlueprint {
  const nodes: MapNode[] = [
    { id: 'N-D1', name: 'Upper Weir Supply Depot', x: 115, y: 120, kind: 'DEPOT', elevationM: 125, status: 'OPERATIONAL' },
    { id: 'N-D2', name: 'South Plateau Logistics Yard', x: 140, y: 510, kind: 'DEPOT', elevationM: 110, status: 'OPERATIONAL' },
    { id: 'N-D3', name: 'Regional Cold-Chain Vault', x: 480, y: 85, kind: 'DEPOT', elevationM: 134, status: 'OPERATIONAL' },
    { id: 'N-D4', name: 'Riverbank Helipad & Airfield', x: 285, y: 315, kind: 'AIRSTRIP', elevationM: 92, status: 'OPERATIONAL' },

    { id: 'N-J1', name: 'North Canal Bridge', x: 315, y: 135, kind: 'JUNCTION', elevationM: 88, status: 'OPERATIONAL' },
    { id: 'N-J2', name: 'Srirangam Floodgate', x: 495, y: 310, kind: 'JUNCTION', elevationM: 38, status: 'OPERATIONAL' },
    { id: 'N-J3', name: 'South Barrage Crossing', x: 360, y: 505, kind: 'JUNCTION', elevationM: 64, status: 'OPERATIONAL' },
    { id: 'N-J4', name: 'East Ridge Bypass', x: 690, y: 125, kind: 'JUNCTION', elevationM: 105, status: 'OPERATIONAL' },

    { id: 'N-H1', name: 'Island Medical Sanctuary', x: 635, y: 315, kind: 'HOSPITAL', elevationM: 29, status: 'OPERATIONAL' },
    { id: 'N-H2', name: 'Delta Town General Hospital', x: 860, y: 205, kind: 'HOSPITAL', elevationM: 48, status: 'OPERATIONAL' },
    { id: 'N-H3', name: 'Downstream Evac Stadium', x: 850, y: 455, kind: 'SHELTER', elevationM: 42, status: 'OPERATIONAL' },
    { id: 'N-H4', name: 'Highland Temple Shelter', x: 595, y: 535, kind: 'SHELTER', elevationM: 74, status: 'OPERATIONAL' },
    { id: 'N-H5', name: 'North Bank Triage Camp', x: 825, y: 85, kind: 'HOSPITAL', elevationM: 86, status: 'OPERATIONAL' },
  ];

  const edges: RoadEdge[] = [
    { id: 'R-1', from: 'N-D1', to: 'N-J1', distanceKm: 20, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.12, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-2', from: 'N-D1', to: 'N-D4', distanceKm: 25, baseSpeedKmh: 75, roadType: 'ARTERIAL', floodRisk: 0.22, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-3', from: 'N-D2', to: 'N-D4', distanceKm: 24, baseSpeedKmh: 75, roadType: 'ARTERIAL', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-4', from: 'N-D2', to: 'N-J3', distanceKm: 22, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.18, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-5', from: 'N-J1', to: 'N-D3', distanceKm: 19, baseSpeedKmh: 85, roadType: 'HIGHWAY', floodRisk: 0.08, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-6', from: 'N-D3', to: 'N-J4', distanceKm: 22, baseSpeedKmh: 85, roadType: 'HIGHWAY', floodRisk: 0.1, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-7', from: 'N-D4', to: 'N-J2', distanceKm: 21, baseSpeedKmh: 65, roadType: 'BRIDGE', floodRisk: 0.78, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-8', from: 'N-J1', to: 'N-J2', distanceKm: 25, baseSpeedKmh: 65, roadType: 'ARTERIAL', floodRisk: 0.65, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-9', from: 'N-J3', to: 'N-J2', distanceKm: 24, baseSpeedKmh: 60, roadType: 'BRIDGE', floodRisk: 0.82, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-10', from: 'N-J2', to: 'N-H1', distanceKm: 16, baseSpeedKmh: 55, roadType: 'BRIDGE', floodRisk: 0.88, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-11', from: 'N-J3', to: 'N-H4', distanceKm: 23, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-12', from: 'N-J4', to: 'N-H5', distanceKm: 16, baseSpeedKmh: 80, roadType: 'HIGHWAY', floodRisk: 0.12, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-13', from: 'N-J4', to: 'N-H2', distanceKm: 21, baseSpeedKmh: 75, roadType: 'ARTERIAL', floodRisk: 0.3, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-14', from: 'N-H5', to: 'N-H2', distanceKm: 15, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.25, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-15', from: 'N-H1', to: 'N-H2', distanceKm: 25, baseSpeedKmh: 60, roadType: 'BRIDGE', floodRisk: 0.75, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-16', from: 'N-H1', to: 'N-H3', distanceKm: 26, baseSpeedKmh: 60, roadType: 'BRIDGE', floodRisk: 0.78, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-17', from: 'N-H4', to: 'N-H3', distanceKm: 26, baseSpeedKmh: 75, roadType: 'HIGHWAY', floodRisk: 0.35, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-18', from: 'N-H2', to: 'N-H3', distanceKm: 24, baseSpeedKmh: 70, roadType: 'ARTERIAL', floodRisk: 0.45, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-AIR1', from: 'N-D4', to: 'N-H1', distanceKm: 35, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-AIR2', from: 'N-D4', to: 'N-H2', distanceKm: 58, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
    { id: 'R-AIR3', from: 'N-D4', to: 'N-H3', distanceKm: 57, baseSpeedKmh: 130, roadType: 'AIR_CORRIDOR', floodRisk: 0.0, status: 'OPEN', trafficFactor: 1.0 },
  ];

  const weatherCells: WeatherCell[] = [
    {
      id: 'WX-R1',
      name: 'Reservoir Spillway Surge',
      type: 'FLASH_FLOOD',
      x: 525,
      y: 315,
      radius: 100,
      vx: 1.6,
      vy: 0.4,
      severity: 5,
      rainfallMmHr: 120,
      windKmh: 72,
      active: true,
    },
    {
      id: 'WX-R2',
      name: 'Downstream Monsoon Squall',
      type: 'STORM_FRONT',
      x: 760,
      y: 355,
      radius: 80,
      vx: -1.1,
      vy: -0.9,
      severity: 4,
      rainfallMmHr: 92,
      windKmh: 105,
      active: true,
    },
  ];

  const depots: SupplierDepot[] = [
    {
      id: 'DEP-1',
      nodeId: 'N-D1',
      name: 'Upper Weir Supply Depot',
      region: 'North Bank',
      reliability: 0.96,
      online: true,
      coldChainCapable: false,
      inventory: emptySupplies({ CLEAN_WATER: 400, MRE_RATIONS: 450, GENERATORS: 40, SHELTER_TARPS: 300 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-2',
      nodeId: 'N-D2',
      name: 'South Plateau Logistics Yard',
      region: 'South Plateau',
      reliability: 0.95,
      online: true,
      coldChainCapable: false,
      inventory: emptySupplies({ CLEAN_WATER: 360, MRE_RATIONS: 320, GENERATORS: 45, MEDICAL_KITS: 190 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-3',
      nodeId: 'N-D3',
      name: 'Regional Cold-Chain Vault',
      region: 'Highland Ridge',
      reliability: 0.98,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 190, MEDICAL_KITS: 320 }),
      reserved: emptySupplies(),
    },
    {
      id: 'DEP-4',
      nodeId: 'N-D4',
      name: 'Riverbank Helipad & Airfield',
      region: 'West Airfield',
      reliability: 0.99,
      online: true,
      coldChainCapable: true,
      inventory: emptySupplies({ COLD_CHAIN_MEDS: 110, MEDICAL_KITS: 180, CLEAN_WATER: 150, GENERATORS: 22 }),
      reserved: emptySupplies(),
    },
  ];

  const hubs: ReliefHub[] = [
    {
      id: 'HUB-1',
      nodeId: 'N-H1',
      name: 'Island Medical Sanctuary',
      type: 'FIELD_HOSPITAL',
      population: 1200,
      priority: 'CRITICAL',
      needs: emptySupplies({ COLD_CHAIN_MEDS: 50, MEDICAL_KITS: 95, CLEAN_WATER: 100 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 2.3,
    },
    {
      id: 'HUB-2',
      nodeId: 'N-H2',
      name: 'Delta Town General Hospital',
      type: 'FIELD_HOSPITAL',
      population: 1950,
      priority: 'CRITICAL',
      needs: emptySupplies({ COLD_CHAIN_MEDS: 55, GENERATORS: 18, MEDICAL_KITS: 110 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 3.1,
    },
    {
      id: 'HUB-3',
      nodeId: 'N-H3',
      name: 'Downstream Evac Stadium',
      type: 'EVAC_SHELTER',
      population: 4100,
      priority: 'CRITICAL',
      needs: emptySupplies({ CLEAN_WATER: 220, MRE_RATIONS: 260, SHELTER_TARPS: 140 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 4.0,
    },
    {
      id: 'HUB-4',
      nodeId: 'N-H4',
      name: 'Highland Temple Shelter',
      type: 'EVAC_SHELTER',
      population: 2200,
      priority: 'HIGH',
      needs: emptySupplies({ MRE_RATIONS: 160, CLEAN_WATER: 130, SHELTER_TARPS: 90 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 7.2,
    },
    {
      id: 'HUB-5',
      nodeId: 'N-H5',
      name: 'North Bank Triage Camp',
      type: 'TRIAGE_CENTER',
      population: 880,
      priority: 'HIGH',
      needs: emptySupplies({ MEDICAL_KITS: 75, GENERATORS: 12, CLEAN_WATER: 80 }),
      delivered: emptySupplies(),
      depletionHoursLeft: 5.4,
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const vehicles: Vehicle[] = [
    makeVehicle('VEH-1', 'KAVERI-01', 'HEAVY_TRUCK', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-2', 'KAVERI-02', 'HEAVY_TRUCK', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-3', 'CRYO-R1', 'REEFER_VAN', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-4', 'CRYO-R2', 'REEFER_VAN', 'DEP-3', nodeMap.get('N-D3')!),
    makeVehicle('VEH-5', 'AMPHIB-R1', 'AMPHIBIOUS_CRAFT', 'DEP-4', nodeMap.get('N-D4')!),
    makeVehicle('VEH-6', 'AMPHIB-R2', 'AMPHIBIOUS_CRAFT', 'DEP-2', nodeMap.get('N-D2')!),
    makeVehicle('VEH-7', 'AMPHIB-R3', 'AMPHIBIOUS_CRAFT', 'DEP-1', nodeMap.get('N-D1')!),
    makeVehicle('VEH-8', 'SKYBRIDGE-1', 'CARGO_UAV', 'DEP-4', nodeMap.get('N-D4')!),
    makeVehicle('VEH-9', 'SKYBRIDGE-2', 'CARGO_UAV', 'DEP-4', nodeMap.get('N-D4')!),
  ];

  return {
    id: 'river-dam-breach',
    name: 'Kaveri Reservoir Breach // River Surge',
    geoAnchor: SCENARIO_GEO_ANCHORS['river-dam-breach'],
    nodes,
    edges,
    weatherCells,
    depots,
    hubs,
    vehicles,
  };
}
