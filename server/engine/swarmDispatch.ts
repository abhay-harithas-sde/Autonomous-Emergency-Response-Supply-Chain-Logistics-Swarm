import {
  PendingDecision,
  ReliefOrder,
  SimulationState,
  SUPPLY_META,
  SupplierDepot,
  Vehicle,
} from '../../shared/types';
import type { LogSwarmMessageFn } from './swarmKinematics';
import { PRIORITY_RANK, selectBestDispatchPlan } from './swarmPlanner';

/** Commits an approved/autonomous allocation plan onto vehicle & order state. */
export function commitOrderDispatch(
  order: ReliefOrder,
  depot: SupplierDepot,
  vehicle: Vehicle,
  routeNodeIds: string[],
  routeEdgeIds: string[],
  routeDesc: string,
  log: LogSwarmMessageFn
): void {
  const meta = SUPPLY_META[order.supply];
  order.status = 'IN_TRANSIT';
  order.reasoning = routeDesc;

  vehicle.status = 'EN_ROUTE';
  vehicle.assignedOrderId = order.id;
  vehicle.routeNodeIds = routeNodeIds;
  vehicle.routeEdgeIds = routeEdgeIds;
  vehicle.routeIndex = 0;
  vehicle.edgeProgress = 0;
  vehicle.cargo = [{ supply: order.supply, quantity: order.quantity }];

  log(
    'BROKER-INV',
    'DISPATCH-FLT',
    'INVENTORY_BID',
    'info',
    `Stock Allocated: ${order.quantity} ${meta.short}`,
    `${depot.name} committed ${order.quantity} ${meta.unit} of ${meta.label} for ${order.hubName}.`,
    { relatedOrderId: order.id }
  );

  log(
    'PATHFINDER-NAV',
    'DISPATCH-FLT',
    'ROUTE_COMPUTED',
    order.blockedShortcutReason ? 'warning' : 'info',
    `Safe Route Locked (${order.routeSafetyScore}% Safety)`,
    routeDesc,
    { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
  );

  log(
    'DISPATCH-FLT',
    'ALL',
    'DISPATCH_ORDER',
    'success',
    `Convoy ${vehicle.callsign} Dispatched`,
    `${vehicle.type.replace('_', ' ')} rolling with ${order.quantity} ${meta.unit} → ${order.hubName} (ETA ${order.etaMinutes}m).`,
    { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
  );
}

/** Runs triage sourcing & A* fleet matching for one pending order. */
export function createSplitRemainderOrder(
  state: SimulationState,
  order: ReliefOrder,
  hub: SimulationState['hubs'][number],
  bestPlan: NonNullable<ReturnType<typeof selectBestDispatchPlan>>,
  originalQty: number,
  nextId: (prefix: string) => string,
  log: LogSwarmMessageFn
): void {
  const meta = SUPPLY_META[order.supply];
  const splitRemainder = originalQty - bestPlan.allocQty;
  const splitOrder: ReliefOrder = {
    id: nextId('ORD'),
    hubId: hub.id,
    hubName: hub.name,
    supply: order.supply,
    quantity: splitRemainder,
    fulfilledQuantity: 0,
    priority: order.priority,
    status: 'PENDING_TRIAGE',
    rerouteCount: 0,
    createdAtTick: state.tick,
    reasoning: `Split-sourcing remainder (${splitRemainder} ${meta.unit}) from secondary depot after ${bestPlan.depot.name} allocated ${bestPlan.allocQty}.`,
  };
  state.orders.push(splitOrder);
  log(
    'BROKER-INV',
    'ORCHESTRATOR-CMD',
    'INVENTORY_BID',
    'info',
    `Multi-Depot Split Order ${splitOrder.id}`,
    `${bestPlan.depot.name}/${bestPlan.vehicle.callsign} carrying ${bestPlan.allocQty} ${meta.unit}; spawned split order ${splitOrder.id} for remaining ${splitRemainder} ${meta.unit}.`,
    { relatedOrderId: splitOrder.id }
  );
}

function queueSupervisedDecision(
  state: SimulationState,
  order: ReliefOrder,
  hub: SimulationState['hubs'][number],
  bestPlan: NonNullable<ReturnType<typeof selectBestDispatchPlan>>,
  routeDesc: string,
  nextId: (prefix: string) => string,
  log: LogSwarmMessageFn
): void {
  const meta = SUPPLY_META[order.supply];
  order.status = 'AWAITING_APPROVAL';
  order.reasoning = `Awaiting operator sign-off: ${routeDesc}`;
  bestPlan.vehicle.status = 'REROUTING';
  bestPlan.vehicle.assignedOrderId = order.id;

  const decision: PendingDecision = {
    id: nextId('DEC'),
    createdAtTick: state.tick,
    agent: 'ORCHESTRATOR-CMD',
    title: `Approve ${bestPlan.vehicle.callsign} → ${hub.name}`,
    description: `Dispatch ${bestPlan.allocQty} ${meta.unit} ${meta.short} from ${bestPlan.depot.name} (${bestPlan.safetyScore}% route safety, ${bestPlan.etaMinutes} min ETA).`,
    orderId: order.id,
    proposedDepotId: bestPlan.depot.id,
    proposedVehicleId: bestPlan.vehicle.id,
    proposedRouteNodeIds: bestPlan.fullNodeIds,
    proposedRouteEdgeIds: bestPlan.fullEdgeIds,
    safetyScore: bestPlan.safetyScore,
    etaMinutes: bestPlan.etaMinutes,
  };
  state.pendingDecisions.push(decision);
  log(
    'ORCHESTRATOR-CMD',
    'ALL',
    'TRIAGE_DECISION',
    'warning',
    `Approval Needed: ${order.id}`,
    decision.description,
    { relatedOrderId: order.id, relatedVehicleId: bestPlan.vehicle.id }
  );
}

function processSingleOrder(
  state: SimulationState,
  order: ReliefOrder,
  nextId: (prefix: string) => string,
  log: LogSwarmMessageFn
): void {
  const hub = state.hubs.find((h) => h.id === order.hubId);
  if (!hub) return;

  const meta = SUPPLY_META[order.supply];
  const candidateDepots = state.depots
    .filter((d) => {
      if (!d.online) return false;
      if (meta.coldChain && !d.coldChainCapable) return false;
      return d.inventory[order.supply] - d.reserved[order.supply] > 0;
    })
    .sort((a, b) => {
      const avA = a.inventory[order.supply] - a.reserved[order.supply];
      const avB = b.inventory[order.supply] - b.reserved[order.supply];
      return avB - avA;
    });

  if (candidateDepots.length === 0) {
    if (order.status !== 'BLOCKED') {
      order.status = 'BLOCKED';
      order.reasoning = `No online regional supplier currently holds unreserved ${meta.label}.`;
      log(
        'BROKER-INV',
        'ORCHESTRATOR-CMD',
        'INVENTORY_BID',
        'warning',
        `Supply Shortage for ${order.id}`,
        `${hub.name} needs ${order.quantity} ${meta.unit} of ${meta.short}, but all depots are depleted or offline.`,
        { relatedOrderId: order.id }
      );
    }
    return;
  }

  const idleVehicles = state.vehicles.filter((v) => v.status === 'IDLE');
  if (idleVehicles.length === 0) {
    order.status = 'SOURCING';
    order.reasoning = 'Inventory located; awaiting next available convoy vehicle.';
    return;
  }

  const bestPlan = selectBestDispatchPlan(
    order,
    hub.nodeId,
    candidateDepots,
    idleVehicles,
    state.nodes,
    state.edges
  );

  if (!bestPlan) {
    order.status = 'BLOCKED';
    order.reasoning = `All ground/air routes from stocked depots to ${hub.name} are currently severed or lack suitable ${meta.coldChain ? 'cold-chain' : 'available'} vehicles.`;
    log(
      'PATHFINDER-NAV',
      'ORCHESTRATOR-CMD',
      'ROUTE_COMPUTED',
      'critical',
      `No Safe Route to ${hub.name}`,
      order.reasoning,
      { relatedOrderId: order.id }
    );
    return;
  }

  const originalQty = order.quantity;
  bestPlan.depot.reserved[order.supply] += bestPlan.allocQty;
  order.quantity = bestPlan.allocQty;
  order.assignedDepotId = bestPlan.depot.id;
  order.assignedDepotName = bestPlan.depot.name;
  order.assignedVehicleId = bestPlan.vehicle.id;
  order.assignedVehicleCallsign = bestPlan.vehicle.callsign;
  order.routeSafetyScore = bestPlan.safetyScore;
  order.etaMinutes = bestPlan.etaMinutes;
  order.blockedShortcutReason = bestPlan.blockedShortcutReason;

  if (bestPlan.allocQty < originalQty) {
    createSplitRemainderOrder(state, order, hub, bestPlan, originalQty, nextId, log);
  }

  const routeDesc = `${bestPlan.depot.name} → ${hub.name} via ${bestPlan.fullNodeIds.length} waypoints (${bestPlan.etaMinutes}m ETA, ${bestPlan.safetyScore}% safety)${
    bestPlan.blockedShortcutReason ? `. ${bestPlan.blockedShortcutReason}` : ''
  }`;

  if (
    state.autonomyMode === 'SUPERVISED' &&
    (order.priority === 'CRITICAL' || bestPlan.safetyScore < 85)
  ) {
    queueSupervisedDecision(state, order, hub, bestPlan, routeDesc, nextId, log);
    return;
  }

  commitOrderDispatch(
    order,
    bestPlan.depot,
    bestPlan.vehicle,
    bestPlan.fullNodeIds,
    bestPlan.fullEdgeIds,
    routeDesc,
    log
  );
}

/**
 * Priority-weighted batched dispatcher: orders all queue items by hub urgency,
 * reserve depletion countdown, and cold-chain sensitivity so critical medical
 * flights claim aerial/cold-chain assets ahead of bulk moderate cargo.
 */
export function executeDispatchCycle(
  state: SimulationState,
  nextId: (prefix: string) => string,
  log: LogSwarmMessageFn
): void {
  const hubMap = new Map(state.hubs.map((h) => [h.id, h]));
  const pending = state.orders
    .filter(
      (o) => o.status === 'PENDING_TRIAGE' || o.status === 'SOURCING' || o.status === 'BLOCKED'
    )
    .sort((a, b) => {
      const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (pDiff !== 0) return pDiff;
      const depA = hubMap.get(a.hubId)?.depletionHoursLeft ?? 12;
      const depB = hubMap.get(b.hubId)?.depletionHoursLeft ?? 12;
      if (depA !== depB) return depA - depB;
      const coldA = SUPPLY_META[a.supply].coldChain ? 1 : 0;
      const coldB = SUPPLY_META[b.supply].coldChain ? 1 : 0;
      return coldB - coldA;
    });

  for (const order of pending) {
    processSingleOrder(state, order, nextId, log);
  }
}

/** Approves a pending HITL dispatch decision and launches the convoy. */
export function approvePendingDispatch(
  state: SimulationState,
  decisionId: string,
  silent: boolean,
  log: LogSwarmMessageFn
): void {
  const idx = state.pendingDecisions.findIndex((d) => d.id === decisionId);
  if (idx === -1) return;
  const dec = state.pendingDecisions[idx];
  state.pendingDecisions.splice(idx, 1);

  const order = state.orders.find((o) => o.id === dec.orderId);
  const depot = state.depots.find((d) => d.id === dec.proposedDepotId);
  const vehicle = state.vehicles.find((v) => v.id === dec.proposedVehicleId);
  if (order && depot && vehicle) {
    if (!silent) {
      log(
        'OPERATOR',
        'DISPATCH-FLT',
        'TRIAGE_DECISION',
        'success',
        `Operator Approved ${dec.orderId}`,
        `Authorized ${vehicle.callsign} dispatch to ${order.hubName}.`,
        { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
      );
    }
    commitOrderDispatch(
      order,
      depot,
      vehicle,
      dec.proposedRouteNodeIds,
      dec.proposedRouteEdgeIds,
      order.reasoning.replace('Awaiting operator sign-off: ', ''),
      log
    );
  }
}

/** Rejects a pending HITL dispatch decision and releases reserved inventory. */
export function rejectPendingDispatch(
  state: SimulationState,
  decisionId: string,
  log: LogSwarmMessageFn
): void {
  const idx = state.pendingDecisions.findIndex((d) => d.id === decisionId);
  if (idx === -1) return;
  const dec = state.pendingDecisions[idx];
  state.pendingDecisions.splice(idx, 1);

  const order = state.orders.find((o) => o.id === dec.orderId);
  const depot = state.depots.find((d) => d.id === dec.proposedDepotId);
  const vehicle = state.vehicles.find((v) => v.id === dec.proposedVehicleId);
  if (order && depot) {
    depot.reserved[order.supply] = Math.max(0, depot.reserved[order.supply] - order.quantity);
    order.status = 'BLOCKED';
    order.reasoning = 'Operator declined proposed dispatch plan.';
  }
  if (vehicle) {
    vehicle.status = 'IDLE';
    vehicle.assignedOrderId = undefined;
  }
  log(
    'OPERATOR',
    'ORCHESTRATOR-CMD',
    'TRIAGE_DECISION',
    'warning',
    `Operator Rejected ${dec.orderId}`,
    `Held convoy ${vehicle?.callsign ?? ''} and released depot reservation.`
  );
}
