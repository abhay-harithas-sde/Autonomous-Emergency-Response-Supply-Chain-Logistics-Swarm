import {
  AgentId,
  MapNode,
  MessageType,
  ReliefOrder,
  SimulationState,
  SUPPLY_META,
  SwarmMessage,
  Vehicle,
} from '../../shared/types';
import { canVehicleUseEdge, findOptimalRoute } from './pathfinder';

export type LogSwarmMessageFn = (
  from: AgentId | 'OPERATOR',
  to: AgentId | 'ALL',
  type: MessageType,
  severity: SwarmMessage['severity'],
  title: string,
  detail: string,
  extra?: { relatedOrderId?: string; relatedVehicleId?: string }
) => void;

/**
 * Dynamically re-computes a safe detour around mid-transit blocked corridors
 * for an active en-route convoy vehicle.
 */
export function rerouteActiveVehicle(
  state: SimulationState,
  vehicle: Vehicle,
  order: ReliefOrder,
  nodeMap: Map<string, MapNode>,
  log: LogSwarmMessageFn
): void {
  const hub = state.hubs.find((h) => h.id === order.hubId);
  if (!hub) return;

  const nextNodeId = vehicle.routeNodeIds[vehicle.routeIndex + 1] ?? vehicle.currentNodeId;
  const anchorNodeId =
    vehicle.edgeProgress > 0.5 && nodeMap.has(nextNodeId) ? nextNodeId : vehicle.currentNodeId;

  const newRoute = findOptimalRoute(anchorNodeId, hub.nodeId, state.nodes, state.edges, vehicle);

  if (!newRoute.reachable) {
    vehicle.status = 'IDLE';
    vehicle.assignedOrderId = undefined;
    order.status = 'BLOCKED';
    order.reasoning = `Mid-transit hazard severed all paths for ${vehicle.callsign} toward ${hub.name}.`;
    log(
      'PATHFINDER-NAV',
      'ORCHESTRATOR-CMD',
      'REROUTE_EXEC',
      'critical',
      `Convoy ${vehicle.callsign} Halted`,
      order.reasoning,
      { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
    );
    return;
  }

  const anchorNode = nodeMap.get(anchorNodeId)!;
  vehicle.currentNodeId = anchorNodeId;
  vehicle.x = anchorNode.x;
  vehicle.y = anchorNode.y;
  vehicle.routeNodeIds = newRoute.nodeIds;
  vehicle.routeEdgeIds = newRoute.edgeIds;
  vehicle.routeIndex = 0;
  vehicle.edgeProgress = 0;

  order.rerouteCount += 1;
  order.status = 'REROUTED';
  order.etaMinutes = newRoute.etaMinutes;
  order.routeSafetyScore = newRoute.safetyScore;
  order.reasoning = `Dynamic detour #${order.rerouteCount} around newly blocked hazard (${newRoute.etaMinutes}m ETA, ${newRoute.safetyScore}% safety).`;

  log(
    'PATHFINDER-NAV',
    'DISPATCH-FLT',
    'REROUTE_EXEC',
    'warning',
    `Dynamic Reroute: ${vehicle.callsign}`,
    `Hazard detected on active corridor! Pivoted ${vehicle.callsign} onto safe detour via ${newRoute.nodeIds.join(' → ')} (${newRoute.safetyScore}% safety, ETA ${newRoute.etaMinutes}m).`,
    { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
  );
}

/** Finalizes delivery accounting at the destination hub and returns asset to IDLE. */
export function completeVehicleDelivery(
  state: SimulationState,
  vehicle: Vehicle,
  order: ReliefOrder,
  log: LogSwarmMessageFn
): void {
  const hub = state.hubs.find((h) => h.id === order.hubId);
  const depot = state.depots.find((d) => d.id === order.assignedDepotId);
  const meta = SUPPLY_META[order.supply];

  if (depot) {
    depot.inventory[order.supply] = Math.max(0, depot.inventory[order.supply] - order.quantity);
    depot.reserved[order.supply] = Math.max(0, depot.reserved[order.supply] - order.quantity);
  }

  if (hub) {
    hub.delivered[order.supply] += order.quantity;
    hub.needs[order.supply] = Math.max(0, hub.needs[order.supply] - order.quantity);
    hub.depletionHoursLeft = Math.min(24, Math.round((hub.depletionHoursLeft + 2.5) * 10) / 10);
    vehicle.currentNodeId = hub.nodeId;
    const hubNode = state.nodes.find((n) => n.id === hub.nodeId);
    if (hubNode) {
      vehicle.x = hubNode.x;
      vehicle.y = hubNode.y;
    }
  }

  order.fulfilledQuantity = order.quantity;
  order.status = 'DELIVERED';
  order.deliveredAtTick = state.tick;
  order.etaMinutes = 0;

  vehicle.status = 'IDLE';
  vehicle.assignedOrderId = undefined;
  vehicle.cargo = [];
  vehicle.routeNodeIds = [];
  vehicle.routeEdgeIds = [];
  vehicle.routeIndex = 0;
  vehicle.edgeProgress = 0;
  vehicle.totalDeliveries += 1;
  vehicle.fuelPct = Math.min(100, vehicle.fuelPct + 12);

  log(
    'DISPATCH-FLT',
    'ORCHESTRATOR-CMD',
    'DISPATCH_ORDER',
    'success',
    `Delivered to ${order.hubName}`,
    `${vehicle.callsign} unloaded ${order.quantity} ${meta.unit} of ${meta.label}. Ready for next swarm assignment.`,
    { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
  );
}

/**
 * Advances all EN_ROUTE vehicles one tick, performing look-ahead hazard detection,
 * auto-refuel support, coordinate interpolation, and delivery completion.
 */
export function advanceAllVehicles(state: SimulationState, log: LogSwarmMessageFn): void {
  const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));
  const edgeMap = new Map(state.edges.map((e) => [e.id, e]));

  for (const vehicle of state.vehicles) {
    if (vehicle.status !== 'EN_ROUTE') continue;
    const order = state.orders.find((o) => o.id === vehicle.assignedOrderId);
    if (!order) {
      vehicle.status = 'IDLE';
      continue;
    }

    const remainingEdges = vehicle.routeEdgeIds.slice(vehicle.routeIndex);
    const hazardAhead = remainingEdges.some((eid) => {
      const edge = edgeMap.get(eid);
      return edge && !canVehicleUseEdge(edge, vehicle, false);
    });

    if (hazardAhead) {
      rerouteActiveVehicle(state, vehicle, order, nodeMap, log);
      if (vehicle.status !== 'EN_ROUTE') continue;
    }

    if (vehicle.routeIndex >= vehicle.routeEdgeIds.length) {
      completeVehicleDelivery(state, vehicle, order, log);
      continue;
    }

    const currentEdge = edgeMap.get(vehicle.routeEdgeIds[vehicle.routeIndex]);
    const fromNodeId = vehicle.routeNodeIds[vehicle.routeIndex];
    const toNodeId = vehicle.routeNodeIds[vehicle.routeIndex + 1];
    const fromNode = nodeMap.get(fromNodeId);
    const toNode = nodeMap.get(toNodeId);

    if (!currentEdge || !fromNode || !toNode) {
      completeVehicleDelivery(state, vehicle, order, log);
      continue;
    }

    const effectiveSpeedKmh = vehicle.canFly
      ? vehicle.speedKmh
      : Math.min(vehicle.speedKmh, currentEdge.baseSpeedKmh) / Math.max(1, currentEdge.trafficFactor);

    const kmPerTick = effectiveSpeedKmh / 30;
    const progressStep = kmPerTick / Math.max(4, currentEdge.distanceKm);

    vehicle.edgeProgress += progressStep;
    vehicle.distanceTraveledKm = Math.round((vehicle.distanceTraveledKm + kmPerTick) * 10) / 10;
    vehicle.fuelPct = Math.max(18, Math.round((vehicle.fuelPct - 0.35) * 10) / 10);
    if (vehicle.fuelPct <= 28) {
      vehicle.fuelPct = 95;
      log(
        'DISPATCH-FLT',
        'ALL',
        'SYSTEM',
        'info',
        `Auto-Refuel Support: ${vehicle.callsign}`,
        `Low-fuel threshold (<28%) reached mid-mission. Forward support pod replenished ${vehicle.callsign} to 95%.`,
        { relatedVehicleId: vehicle.id }
      );
    }
    vehicle.headingDeg = (Math.atan2(toNode.y - fromNode.y, toNode.x - fromNode.x) * 180) / Math.PI;

    if (vehicle.edgeProgress >= 1) {
      vehicle.routeIndex += 1;
      vehicle.edgeProgress = 0;
      vehicle.currentNodeId = toNode.id;
      vehicle.x = toNode.x;
      vehicle.y = toNode.y;

      if (vehicle.routeIndex >= vehicle.routeEdgeIds.length) {
        completeVehicleDelivery(state, vehicle, order, log);
      }
    } else {
      vehicle.x = fromNode.x + (toNode.x - fromNode.x) * vehicle.edgeProgress;
      vehicle.y = fromNode.y + (toNode.y - fromNode.y) * vehicle.edgeProgress;
    }
  }
}

/** Handles direct operator REFUEL or RECALL commands for a specific fleet unit. */
export function executeVehicleCommand(
  state: SimulationState,
  vehicleId: string,
  action: 'REFUEL' | 'RECALL',
  log: LogSwarmMessageFn
): void {
  const vehicle = state.vehicles.find((v) => v.id === vehicleId);
  if (!vehicle) return;

  if (action === 'REFUEL') {
    vehicle.fuelPct = 100;
    log(
      'OPERATOR',
      'DISPATCH-FLT',
      'SYSTEM',
      'info',
      `Field Refuel: ${vehicle.callsign}`,
      `Emergency fuel pod topped ${vehicle.callsign} to 100%.`,
      { relatedVehicleId: vehicle.id }
    );
    return;
  }

  const depot = state.depots.find((d) => d.id === vehicle.homeDepotId) ?? state.depots[0];
  if (vehicle.assignedOrderId) {
    const order = state.orders.find((o) => o.id === vehicle.assignedOrderId);
    if (order) {
      order.status = 'PENDING_TRIAGE';
      order.assignedVehicleId = undefined;
      order.assignedVehicleCallsign = undefined;
      if (order.assignedDepotId) {
        const d = state.depots.find((dep) => dep.id === order.assignedDepotId);
        if (d) d.reserved[order.supply] = Math.max(0, d.reserved[order.supply] - order.quantity);
      }
    }
  }
  if (depot) {
    const homeNode = state.nodes.find((n) => n.id === depot.nodeId);
    if (homeNode) {
      vehicle.currentNodeId = homeNode.id;
      vehicle.x = homeNode.x;
      vehicle.y = homeNode.y;
    }
  }
  vehicle.status = 'IDLE';
  vehicle.assignedOrderId = undefined;
  vehicle.cargo = [];
  vehicle.routeNodeIds = [];
  vehicle.routeEdgeIds = [];
  vehicle.routeIndex = 0;
  vehicle.edgeProgress = 0;
  vehicle.fuelPct = 100;
  log(
    'OPERATOR',
    'DISPATCH-FLT',
    'DISPATCH_ORDER',
    'warning',
    `Recalled ${vehicle.callsign}`,
    `Returned ${vehicle.callsign} to home depot standby and released order for swarm re-triage.`,
    { relatedVehicleId: vehicle.id }
  );
}

/** Pre-stages idle UAVs back to their home airstrip or depot for rapid air-bridge readiness. */
export function preStageIdleUavs(state: SimulationState, log: LogSwarmMessageFn): void {
  for (const v of state.vehicles) {
    if (v.canFly && v.status === 'IDLE') {
      const homeDepot = state.depots.find((d) => d.id === v.homeDepotId && d.online);
      const homeNode = homeDepot
        ? state.nodes.find((n) => n.id === homeDepot.nodeId)
        : undefined;
      if (homeNode && v.currentNodeId !== homeNode.id) {
        v.currentNodeId = homeNode.id;
        v.x = homeNode.x;
        v.y = homeNode.y;
        v.fuelPct = 100;
        log(
          'DISPATCH-FLT',
          'ORCHESTRATOR-CMD',
          'SYSTEM',
          'info',
          `UAV Pre-Staged: ${v.callsign}`,
          `Repositioned idle ${v.callsign} back to ${homeDepot!.name} (100% battery) for rapid cold-chain sortie.`
        );
      }
    }
  }
}
