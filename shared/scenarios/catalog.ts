import {
  GeoAnchor,
  MapNode,
  ReliefHub,
  RoadEdge,
  ScenarioId,
  ScenarioMeta,
  SupplierDepot,
  Vehicle,
  WeatherCell,
} from '../types';

export const SCENARIO_GEO_ANCHORS: Record<ScenarioId, GeoAnchor> = {
  'coastal-cyclone': {
    lat: 12.92,
    lng: 79.92,
    latSpan: 0.72,
    lngSpan: 1.05,
    zoom: 10,
    regionLabel: 'Coromandel Delta â€¢ Tamil Nadu Coast, IN',
  },
  'mountain-seismic': {
    lat: 30.38,
    lng: 79.05,
    latSpan: 0.65,
    lngSpan: 0.98,
    zoom: 10,
    regionLabel: 'Garhwal Himalayan Corridor â€¢ Uttarakhand, IN',
  },
  'urban-grid-collapse': {
    lat: 19.09,
    lng: 72.92,
    latSpan: 0.36,
    lngSpan: 0.52,
    zoom: 11,
    regionLabel: 'Mumbai Metropolitan Basin â€¢ Maharashtra, IN',
  },
  'river-dam-breach': {
    lat: 10.85,
    lng: 78.68,
    latSpan: 0.68,
    lngSpan: 1.02,
    zoom: 10,
    regionLabel: 'Kaveri River Basin â€¢ Tiruchirappalli, IN',
  },
};

/** Converts normalized simulation canvas (x, y) coordinates into geographic [latitude, longitude] coordinates. */
export function xyToLatLng(x: number, y: number, anchor: GeoAnchor): [number, number] {
  const lat = anchor.lat + (0.5 - y / 640) * anchor.latSpan;
  const lng = anchor.lng + (x / 1000 - 0.5) * anchor.lngSpan;
  return [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
}

export const SCENARIO_CATALOG: ScenarioMeta[] = [
  {
    id: 'coastal-cyclone',
    name: 'Cyclone Vayu // Delta Flash Flood',
    subtitle: 'Coastal Region â€¢ Cat-4 Storm Surge & Bridge Washouts',
    severityBadge: 'DEFCON-2 FLOOD',
    regionLabel: 'Coromandel Delta (12.92Â°N, 79.92Â°E)',
    threatScore: 92,
    assetsSummary: '4 Depots â€¢ 6 Hubs â€¢ 9 Assets (incl. 2 Amphibious, 2 UAV)',
    highlights: ['Bridge Washout Detours', 'Cold-Chain Insulin Priority', 'Amphibious & Air Corridors'],
    description:
      'Rapid coastal flooding has inundated low-lying causeways and threatened coastal field hospitals. Amphibious craft, cargo UAVs, and highland highway detours must sustain cold-chain insulin and potable water deliveries.',
  },
  {
    id: 'mountain-seismic',
    name: 'Alpine Fault 7.2 // Landslide Corridor',
    subtitle: 'Mountain Valley â€¢ Severed Passes & Cold-Chain Emergency',
    severityBadge: 'SEISMIC CRITICAL',
    regionLabel: 'Garhwal Himalaya (30.38Â°N, 79.05Â°E)',
    threatScore: 89,
    assetsSummary: '3 Depots â€¢ 5 Hubs â€¢ 8 Assets (incl. 3 High-Altitude UAV)',
    highlights: ['Rockslide Pass Avoidance', 'Alpine Helipad Relays', 'Trauma & Plasma Triage'],
    description:
      'Major seismic aftershocks have triggered rockslides across primary mountain passes. Multi-supplier split sourcing and air-corridor UAV relays must bypass blocked tunnels before trauma centers deplete.',
  },
  {
    id: 'urban-grid-collapse',
    name: 'Metro Grid Blackout // Cascading Storm',
    subtitle: 'Metropolitan Basin â€¢ Power Outages & Multi-Depot Shortages',
    severityBadge: 'GRID EMERGENCY',
    regionLabel: 'Metro Basin (19.09Â°N, 72.92Â°E)',
    threatScore: 86,
    assetsSummary: '4 Depots â€¢ 5 Hubs â€¢ 8 Assets (incl. 3 Heavy Generator Haulers)',
    highlights: ['Substation Generator Ops', 'Mega-Shelter Water Logistics', 'Squall-Line Rerouting'],
    description:
      'Severe convective storms and substation failures have triggered regional power loss and fuel bottlenecks across dense evacuation shelters. Swarm agents must balance generator allocation and storm-front rerouting.',
  },
  {
    id: 'river-dam-breach',
    name: 'Kaveri Reservoir Breach // River Surge',
    subtitle: 'River Basin â€¢ Spillway Overflow & Multi-Island Triage',
    severityBadge: 'HYDRO CRITICAL',
    regionLabel: 'Kaveri Basin (10.85Â°N, 78.68Â°E)',
    threatScore: 94,
    assetsSummary: '4 Depots â€¢ 5 Hubs â€¢ 9 Assets (incl. 3 Amphibious, 2 UAV)',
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
