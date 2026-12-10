import { SimulationState, WeatherCell, WeatherHazardType } from '../../shared/types';
import { canVehicleUseEdge } from './pathfinder';
import { rerouteActiveVehicle, type LogSwarmMessageFn } from './swarmKinematics';

export interface ChaosDisruptionEvent {
  type: 'FLASH_FLOOD' | 'BRIDGE_COLLAPSE' | 'DEMAND_SPIKE' | 'DEPOT_OUTAGE' | 'CLEAR_MANUAL';
  x?: number;
  y?: number;
  edgeId?: string;
  hubId?: string;
  depotId?: string;
}

function triggerFlashFlood(
  state: SimulationState,
  event: ChaosDisruptionEvent,
  nextId: (prefix: string) => string,
  log: LogSwarmMessageFn,
  evaluateWeatherImpact: (announce: boolean) => void
): void {
  const cell: WeatherCell = {
    id: nextId('WX'),
    name: `Flash Flood Cell #${state.weatherCells.length + 1}`,
    type: 'FLASH_FLOOD' as WeatherHazardType,
    x: event.x ?? 480,
    y: event.y ?? 300,
    radius: 90,
    vx: (Math.random() - 0.5) * 2.2,
    vy: (Math.random() - 0.5) * 2.2,
    severity: 5,
    rainfallMmHr: 135,
    windKmh: 95,
    active: true,
  };
  state.weatherCells.push(cell);
  log(
    'SENTINEL-WX',
    'ALL',
    'HAZARD_ALERT',
    'critical',
    'Sudden Flash Flood Spawned',
    `${cell.name} detected at (${Math.round(cell.x)}, ${Math.round(cell.y)}) with ${cell.rainfallMmHr}mm/hr rainfall.`
  );
  evaluateWeatherImpact(true);
}

function rerouteAffectedConvoys(state: SimulationState, log: LogSwarmMessageFn): void {
  const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));
  const edgeMap = new Map(state.edges.map((e) => [e.id, e]));
  for (const v of state.vehicles) {
    if (v.status !== 'EN_ROUTE') continue;
    const remaining = v.routeEdgeIds.slice(v.routeIndex);
    const hasBlocked = remaining.some((eid) => {
      const edge = edgeMap.get(eid);
      return edge && !canVehicleUseEdge(edge, v, false);
    });
    if (!hasBlocked) continue;
    const order = state.orders.find((o) => o.id === v.assignedOrderId);
    if (order) rerouteActiveVehicle(state, v, order, nodeMap, log);
  }
}

/**
 * Applies a chaos disruption scenario to simulation state, re-evaluates weather/road blocks,
 * and triggers immediate mid-transit rerouting for affected vehicles.
 */
export function applyChaosDisruption(
  state: SimulationState,
  event: ChaosDisruptionEvent,
  deps: {
    nextId: (prefix: string) => string;
    log: LogSwarmMessageFn;
    evaluateWeatherImpact: (announce: boolean) => void;
    generateOrdersFromHubs: () => void;
  }
): void {
  const { nextId, log, evaluateWeatherImpact, generateOrdersFromHubs } = deps;

  if (event.type === 'FLASH_FLOOD') {
    triggerFlashFlood(state, event, nextId, log, evaluateWeatherImpact);
  } else if (event.type === 'BRIDGE_COLLAPSE') {
    const targetEdge =
      state.edges.find((e) => e.id === event.edgeId) ??
      state.edges.find((e) => e.roadType === 'BRIDGE' && e.status !== 'BLOCKED') ??
      state.edges.find((e) => e.roadType !== 'AIR_CORRIDOR' && e.status !== 'BLOCKED');
    if (targetEdge) {
      targetEdge.manuallyBlocked = true;
      targetEdge.status = 'BLOCKED';
      targetEdge.hazardReason = 'Structural Collapse / Washout';
      log(
        'SENTINEL-WX',
        'PATHFINDER-NAV',
        'HAZARD_ALERT',
        'critical',
        `Infrastructure Failure: ${targetEdge.from}↔${targetEdge.to}`,
        `Structural collapse reported on segment ${targetEdge.id}. Ground & amphibious traffic prohibited.`
      );
    }
  } else if (event.type === 'DEMAND_SPIKE') {
    const hub =
      state.hubs.find((h) => h.id === event.hubId) ??
      state.hubs[Math.floor(Math.random() * state.hubs.length)];
    if (hub) {
      hub.priority = 'CRITICAL';
      hub.depletionHoursLeft = Math.min(hub.depletionHoursLeft, 2.0);
      hub.needs.MEDICAL_KITS += 65;
      hub.needs.COLD_CHAIN_MEDS += 30;
      hub.needs.CLEAN_WATER += 90;
      log(
        'ORCHESTRATOR-CMD',
        'BROKER-INV',
        'TRIAGE_DECISION',
        'critical',
        `Surge Event at ${hub.name}`,
        `Mass casualty / evacuee surge! Added +65 MED, +30 COLD, +90 H2O to critical triage queue.`
      );
      generateOrdersFromHubs();
    }
  } else if (event.type === 'DEPOT_OUTAGE') {
    const depot =
      state.depots.find((d) => d.id === event.depotId) ?? state.depots.find((d) => d.online);
    if (depot) {
      depot.online = false;
      log(
        'BROKER-INV',
        'ORCHESTRATOR-CMD',
        'INVENTORY_BID',
        'critical',
        `Supplier Offline: ${depot.name}`,
        `Power/road failure knocked ${depot.name} offline. Re-allocating pending orders to backup regional suppliers.`
      );
    }
  } else if (event.type === 'CLEAR_MANUAL') {
    for (const edge of state.edges) edge.manuallyBlocked = false;
    for (const depot of state.depots) depot.online = true;
    if (state.weatherCells.length > 2) state.weatherCells = state.weatherCells.slice(0, 2);
    evaluateWeatherImpact(true);
    log(
      'OPERATOR',
      'ALL',
      'SYSTEM',
      'info',
      'Emergency Overrides Cleared',
      'Restored offline depots and cleared manual roadblocks.'
    );
  }

  rerouteAffectedConvoys(state, log);
}

/** Toggles a supplier depot online or offline and logs backup allocation transition. */
export function applyDepotToggle(
  state: SimulationState,
  depotId: string,
  log: LogSwarmMessageFn
): boolean {
  const depot = state.depots.find((d) => d.id === depotId);
  if (!depot) return false;
  depot.online = !depot.online;
  log(
    'OPERATOR',
    'BROKER-INV',
    'INVENTORY_BID',
    depot.online ? 'success' : 'critical',
    `${depot.name} → ${depot.online ? 'ONLINE' : 'OFFLINE'}`,
    depot.online
      ? `Restored regional supply operations at ${depot.name}.`
      : `Operator took ${depot.name} offline; BROKER-INV rerouting sourcing to backup depots.`
  );
  return true;
}

/** Reopens a blocked ground edge cleanly or reports whether bridge collapse is needed. */
export function reopenBlockedEdge(
  state: SimulationState,
  edgeId: string,
  log: LogSwarmMessageFn,
  evaluateWeatherImpact: (announce: boolean) => void
): 'MISSING' | 'REOPENED' | 'NEEDS_COLLAPSE' {
  const edge = state.edges.find((e) => e.id === edgeId);
  if (!edge || edge.roadType === 'AIR_CORRIDOR') return 'MISSING';
  if (edge.status !== 'BLOCKED') return 'NEEDS_COLLAPSE';

  edge.manuallyBlocked = false;
  edge.status = 'OPEN';
  edge.hazardReason = undefined;
  edge.trafficFactor = 1.0;
  log(
    'OPERATOR',
    'PATHFINDER-NAV',
    'HAZARD_ALERT',
    'success',
    `Corridor Reopened: ${edge.from}↔${edge.to}`,
    `Operator cleared blockage on ${edge.id}; PATHFINDER-NAV may resume ground routing.`
  );
  evaluateWeatherImpact(false);
  return 'REOPENED';
}
