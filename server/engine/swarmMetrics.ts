import type { SimulationState, TelemetryPoint } from '../../shared/types';

/**
 * Computes real-time KPI metrics from the current simulation state and optionally
 * appends a point to the rolling 40-sample telemetry buffer.
 */
export function computeMetricsSnapshot(
  state: SimulationState,
  recordTelemetry: boolean
): { metrics: SimulationState['metrics']; telemetryPoint?: TelemetryPoint } {
  let totalNeededRemaining = 0;
  let totalDelivered = 0;
  let popServed = 0;

  for (const hub of state.hubs) {
    const hubRem = Object.values(hub.needs).reduce((a, b) => a + b, 0);
    const hubDel = Object.values(hub.delivered).reduce((a, b) => a + b, 0);
    totalNeededRemaining += hubRem;
    totalDelivered += hubDel;
    const ratio = hubDel + hubRem > 0 ? hubDel / (hubDel + hubRem) : 1;
    popServed += Math.round(hub.population * ratio);
  }

  const totalVolume = totalDelivered + totalNeededRemaining;
  const fulfillmentRatePct = totalVolume > 0 ? Math.round((totalDelivered / totalVolume) * 100) : 100;

  const groundEdges = state.edges.filter((e) => e.roadType !== 'AIR_CORRIDOR');
  const blockedEdges = groundEdges.filter((e) => e.status === 'BLOCKED').length;
  const cautionEdges = groundEdges.filter((e) => e.status === 'CAUTION').length;
  const safeRouteIntegrityPct =
    groundEdges.length > 0
      ? Math.round(((groundEdges.length - blockedEdges) / groundEdges.length) * 100)
      : 100;

  const activeOrders = state.orders.filter(
    (o) => o.status === 'IN_TRANSIT' || o.status === 'REROUTED'
  );
  const avgEta =
    activeOrders.length > 0
      ? Math.round(activeOrders.reduce((s, o) => s + (o.etaMinutes ?? 0), 0) / activeOrders.length)
      : 0;

  const avgSafety =
    activeOrders.length > 0
      ? Math.round(
          activeOrders.reduce((s, o) => s + (o.routeSafetyScore ?? 100), 0) / activeOrders.length
        )
      : 100;

  const reroutesExecuted = state.orders.reduce((s, o) => s + o.rerouteCount, 0);
  const activeConvoys = state.vehicles.filter((v) => v.status === 'EN_ROUTE').length;
  const idleVehicles = state.vehicles.filter((v) => v.status === 'IDLE').length;

  const metrics: SimulationState['metrics'] = {
    fulfillmentRatePct,
    totalUnitsNeeded: totalVolume,
    totalUnitsDelivered: totalDelivered,
    activeConvoys,
    idleVehicles,
    safeRouteIntegrityPct,
    blockedEdges,
    cautionEdges,
    totalEdges: groundEdges.length,
    avgDeliveryEtaMin: avgEta,
    reroutesExecuted,
    populationServed: popServed,
    totalPopulation: state.hubs.reduce((s, h) => s + h.population, 0),
    agentActionsCount: state.metrics.agentActionsCount,
  };

  if (!recordTelemetry) {
    return { metrics };
  }

  return {
    metrics,
    telemetryPoint: {
      tick: state.tick,
      label: state.simTimeLabel,
      fulfillmentPct: fulfillmentRatePct,
      activeConvoys,
      blockedRoadsPct:
        groundEdges.length > 0 ? Math.round((blockedEdges / groundEdges.length) * 100) : 0,
      avgSafetyScore: avgSafety,
    },
  };
}
