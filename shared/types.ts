export type SupplyType =
  | 'MEDICAL_KITS'
  | 'CLEAN_WATER'
  | 'MRE_RATIONS'
  | 'GENERATORS'
  | 'COLD_CHAIN_MEDS'
  | 'SHELTER_TARPS';

export const SUPPLY_META: Record<
  SupplyType,
  { label: string; short: string; unit: string; coldChain: boolean; weightPerUnit: number; color: string }
> = {
  MEDICAL_KITS: {
    label: 'Trauma & Medical Kits',
    short: 'MED',
    unit: 'kits',
    coldChain: false,
    weightPerUnit: 1,
    color: '#f43f5e',
  },
  CLEAN_WATER: {
    label: 'Potable Water Pallets',
    short: 'H2O',
    unit: 'pallets',
    coldChain: false,
    weightPerUnit: 2,
    color: '#38bdf8',
  },
  MRE_RATIONS: {
    label: 'Emergency Food Rations',
    short: 'MRE',
    unit: 'crates',
    coldChain: false,
    weightPerUnit: 1,
    color: '#f59e0b',
  },
  GENERATORS: {
    label: 'Mobile Power Generators',
    short: 'GEN',
    unit: 'units',
    coldChain: false,
    weightPerUnit: 4,
    color: '#a855f7',
  },
  COLD_CHAIN_MEDS: {
    label: 'Cold-Chain Plasma & Insulin',
    short: 'COLD',
    unit: 'packs',
    coldChain: true,
    weightPerUnit: 1,
    color: '#2dd4bf',
  },
  SHELTER_TARPS: {
    label: 'Thermal Tents & Tarps',
    short: 'TENT',
    unit: 'bundles',
    coldChain: false,
    weightPerUnit: 1.5,
    color: '#84cc16',
  },
};

export type NodeKind = 'DEPOT' | 'SHELTER' | 'HOSPITAL' | 'JUNCTION' | 'AIRSTRIP';
export type RoadType = 'HIGHWAY' | 'ARTERIAL' | 'BRIDGE' | 'MOUNTAIN_PASS' | 'AIR_CORRIDOR';
export type EdgeStatus = 'OPEN' | 'CAUTION' | 'BLOCKED';
export type PriorityLevel = 'CRITICAL' | 'HIGH' | 'MODERATE';

export interface MapNode {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: NodeKind;
  elevationM: number;
  status: 'OPERATIONAL' | 'DEGRADED' | 'ISOLATED';
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  distanceKm: number;
  baseSpeedKmh: number;
  roadType: RoadType;
  floodRisk: number; // 0..1 baseline vulnerability
  status: EdgeStatus;
  hazardReason?: string;
  trafficFactor: number; // >= 1.0 slowdown multiplier
  manuallyBlocked?: boolean;
}

export type WeatherHazardType =
  | 'CYCLONE_CELL'
  | 'FLASH_FLOOD'
  | 'LANDSLIDE_ZONE'
  | 'STORM_FRONT'
  | 'AFTERSHOCK_ZONE';

export interface WeatherCell {
  id: string;
  name: string;
  type: WeatherHazardType;
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  severity: number; // 1..5
  rainfallMmHr: number;
  windKmh: number;
  active: boolean;
}

export interface SupplierDepot {
  id: string;
  nodeId: string;
  name: string;
  region: string;
  reliability: number; // 0..1
  online: boolean;
  coldChainCapable: boolean;
  inventory: Record<SupplyType, number>;
  reserved: Record<SupplyType, number>;
}

export interface ReliefHub {
  id: string;
  nodeId: string;
  name: string;
  type: 'FIELD_HOSPITAL' | 'EVAC_SHELTER' | 'TRIAGE_CENTER';
  population: number;
  priority: PriorityLevel;
  needs: Record<SupplyType, number>;
  delivered: Record<SupplyType, number>;
  depletionHoursLeft: number;
}

export type VehicleType = 'HEAVY_TRUCK' | 'REEFER_VAN' | 'AMPHIBIOUS_CRAFT' | 'CARGO_UAV';
export type VehicleStatus = 'IDLE' | 'EN_ROUTE' | 'REROUTING' | 'UNLOADING' | 'RETURNING' | 'REFUELING';

export interface Vehicle {
  id: string;
  callsign: string;
  type: VehicleType;
  homeDepotId: string;
  currentNodeId: string;
  x: number;
  y: number;
  headingDeg: number;
  status: VehicleStatus;
  capacityUnits: number;
  speedKmh: number;
  fuelPct: number;
  coldChain: boolean;
  canTraverseFlood: boolean;
  canFly: boolean;
  assignedOrderId?: string;
  routeNodeIds: string[];
  routeEdgeIds: string[];
  routeIndex: number;
  edgeProgress: number; // 0..1 along current edge
  cargo: { supply: SupplyType; quantity: number }[];
  totalDeliveries: number;
  distanceTraveledKm: number;
}

export type OrderStatus =
  | 'PENDING_TRIAGE'
  | 'SOURCING'
  | 'AWAITING_APPROVAL'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'REROUTED'
  | 'DELIVERED'
  | 'BLOCKED';

export interface ReliefOrder {
  id: string;
  hubId: string;
  hubName: string;
  supply: SupplyType;
  quantity: number;
  fulfilledQuantity: number;
  priority: PriorityLevel;
  status: OrderStatus;
  assignedDepotId?: string;
  assignedDepotName?: string;
  assignedVehicleId?: string;
  assignedVehicleCallsign?: string;
  routeSafetyScore?: number; // 0..100
  etaMinutes?: number;
  rerouteCount: number;
  createdAtTick: number;
  deliveredAtTick?: number;
  reasoning: string;
  blockedShortcutReason?: string;
}

export type AgentId =
  | 'SENTINEL-WX'
  | 'BROKER-INV'
  | 'PATHFINDER-NAV'
  | 'DISPATCH-FLT'
  | 'ORCHESTRATOR-CMD';

export type MessageType =
  | 'HAZARD_ALERT'
  | 'INVENTORY_BID'
  | 'ROUTE_COMPUTED'
  | 'REROUTE_EXEC'
  | 'DISPATCH_ORDER'
  | 'TRIAGE_DECISION'
  | 'SITREP'
  | 'SYSTEM';

export interface SwarmMessage {
  id: string;
  tick: number;
  timestamp: string;
  from: AgentId | 'OPERATOR';
  to: AgentId | 'ALL';
  type: MessageType;
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  detail: string;
  relatedOrderId?: string;
  relatedVehicleId?: string;
}

export interface PendingDecision {
  id: string;
  createdAtTick: number;
  agent: AgentId;
  title: string;
  description: string;
  orderId: string;
  proposedDepotId: string;
  proposedVehicleId: string;
  proposedRouteNodeIds: string[];
  proposedRouteEdgeIds: string[];
  safetyScore: number;
  etaMinutes: number;
}

export interface TelemetryPoint {
  tick: number;
  label: string;
  fulfillmentPct: number;
  activeConvoys: number;
  blockedRoadsPct: number;
  avgSafetyScore: number;
}

export interface SwarmMetrics {
  fulfillmentRatePct: number;
  totalUnitsNeeded: number;
  totalUnitsDelivered: number;
  activeConvoys: number;
  idleVehicles: number;
  safeRouteIntegrityPct: number;
  blockedEdges: number;
  cautionEdges: number;
  totalEdges: number;
  avgDeliveryEtaMin: number;
  reroutesExecuted: number;
  populationServed: number;
  totalPopulation: number;
  agentActionsCount: Record<AgentId, number>;
}

export type ScenarioId =
  | 'coastal-cyclone'
  | 'mountain-seismic'
  | 'urban-grid-collapse'
  | 'river-dam-breach';
export type AutonomyMode = 'AUTONOMOUS' | 'SUPERVISED';

export interface GeoAnchor {
  lat: number;
  lng: number;
  latSpan: number;
  lngSpan: number;
  zoom: number;
  regionLabel: string;
}

export interface HourlyForecastPoint {
  timeLabel: string;
  precipMm: number;
  windKmh: number;
}

export interface LiveWeatherTelemetry {
  source: 'OPEN_METEO_API' | 'SYNTHETIC_MODEL';
  regionLabel: string;
  lat: number;
  lng: number;
  temperatureC: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  precipitationMm: number;
  cloudCoverPct?: number;
  weatherLabel: string;
  syncedAt: string;
  hourlyForecast: HourlyForecastPoint[];
}

export interface SatelliteHazardEvent {
  id: string;
  title: string;
  category: string;
  severityLabel: string;
  lat: number;
  lng: number;
  distanceKm: number;
  updatedAt: string;
}

export interface LiveSatelliteTelemetry {
  source: 'LIVE_SATELLITE_FEED' | 'ORBITAL_MODEL';
  uplinkStatus: 'CONNECTED' | 'DEGRADED';
  passLabel: string;
  activeGlobalEvents: number;
  nearbySeismicCount: number;
  maxSeismicMagnitude: number | null;
  cloudCoverPct: number;
  uavVisibilityKm: number;
  radarTilePath: string | null;
  events: SatelliteHazardEvent[];
  syncedAt: string;
}

export interface NavicSatelliteLock {
  prn: string;
  orbitType: 'GEO' | 'IGSO';
  longitudeDeg: number;
  elevationDeg: number;
  azimuthDeg: number;
  band: 'L5 + S' | 'L1 + L5 + S';
  locked: boolean;
}

export interface NavicConstellationStatus {
  system: 'NavIC (IRNSS)';
  coverageZone: 'PRIMARY_INDIA' | 'EXTENDED_REGIONAL' | 'OUTSIDE';
  lockedCount: number;
  totalTracked: number;
  pdopEstimate: number;
  nominalAccuracyMeters: number;
  dualFrequencyBand: string;
  satellites: NavicSatelliteLock[];
  computedAt: string;
}

export interface IndiaGovAlert {
  identifier: string;
  disasterType: string;
  severity: string;
  severityLevel: string;
  areaDescription: string;
  warningMessage: string;
  effectiveStart: string;
  effectiveEnd: string;
}

export interface IndiaGovTelemetry {
  bhuvanWmsUrl: string;
  bhuvanBaseLayer: string;
  bhuvanRoadLayer: string;
  bhuvanWaterLayer: string;
  sachetSource: 'NDMA_SACHET_LIVE' | 'NDMA_FALLBACK';
  alerts: IndiaGovAlert[];
  syncedAt: string;
}

export interface ScenarioMeta {
  id: ScenarioId;
  name: string;
  subtitle: string;
  severityBadge: string;
  regionLabel: string;
  threatScore: number;
  assetsSummary: string;
  highlights: string[];
  description: string;
}

export interface ReplayFrame {
  tick: number;
  simTimeLabel: string;
  headlineEvent: string;
  fulfillmentPct: number;
  activeConvoys: number;
  blockedEdges: number;
  weatherCells: { id: string; x: number; y: number; radius: number }[];
  vehicles: { id: string; callsign: string; x: number; y: number; status: VehicleStatus }[];
}

export interface SimulationState {
  scenarioId: ScenarioId;
  scenarioName: string;
  geoAnchor: GeoAnchor;
  liveWeather: LiveWeatherTelemetry;
  satelliteTelemetry?: LiveSatelliteTelemetry;
  navicTelemetry?: NavicConstellationStatus;
  indiaGovTelemetry?: IndiaGovTelemetry;
  tick: number;
  simTimeLabel: string;
  running: boolean;
  speedMultiplier: 1 | 2 | 5;
  autonomyMode: AutonomyMode;
  nodes: MapNode[];
  edges: RoadEdge[];
  weatherCells: WeatherCell[];
  depots: SupplierDepot[];
  hubs: ReliefHub[];
  vehicles: Vehicle[];
  orders: ReliefOrder[];
  messages: SwarmMessage[];
  pendingDecisions: PendingDecision[];
  telemetry: TelemetryPoint[];
  metrics: SwarmMetrics;
}

export type CommanderRank =
  | 'FIELD_OFFICER'
  | 'SENIOR_COORDINATOR'
  | 'ADMIN'
  | 'SUPREME_COMMANDER';

export type EffectiveAuthRank = CommanderRank | 'DEMO_COMMANDER';

export const ADMIN_RANKS: readonly CommanderRank[] = ['ADMIN', 'SUPREME_COMMANDER'];

/** Returns true if the provided commander rank holds standard or higher Admin privileges. */
export function isAdminRank(rank?: string | null): boolean {
  return rank === 'ADMIN' || rank === 'SUPREME_COMMANDER';
}

/** Returns true only for Supreme Commander higher-rank administrators. */
export function isHigherRankAdmin(rank?: string | null): boolean {
  return rank === 'SUPREME_COMMANDER';
}

export interface DemoAccessCodeSummary {
  id: string;
  codePrefix: string;
  label: string;
  createdByEmail: string;
  createdByRank: 'ADMIN' | 'SUPREME_COMMANDER';
  maxUses: number;
  usesCount: number;
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
  storage?: 'SUPABASE_DB' | 'SERVER_MEMORY';
}
