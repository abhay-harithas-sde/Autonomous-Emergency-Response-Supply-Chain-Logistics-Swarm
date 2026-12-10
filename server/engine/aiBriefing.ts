import { SimulationState, SUPPLY_META, SupplyType } from '../../shared/types';
import { generateGeminiBriefingJson } from './geminiService';
import { forecastIncomingCorridorHazards, type CorridorForecastHazard } from './swarmHazards';
import { computeRouteComparison } from './swarmPlanner';

export interface BriefingResponse {
  mode: 'GEMINI_AI' | 'SWARM_SYNTHESIS';
  generatedAt: string;
  headline: string;
  summary: string;
  risks: string[];
  recommendations: string[];
  stormForecast?: CorridorForecastHazard[];
}

export function buildDeterministicBriefing(
  state: SimulationState,
  question?: string
): BriefingResponse {
  const { metrics, hubs, edges, vehicles, depots, orders } = state;
  const criticalHubs = hubs
    .filter((h) => Object.values(h.needs).some((v) => v > 0))
    .sort((a, b) => a.depletionHoursLeft - b.depletionHoursLeft);

  const blockedCorridors = edges.filter((e) => e.status === 'BLOCKED');
  const isolatedNodes = state.nodes.filter((n) => n.status === 'ISOLATED');
  const offlineDepots = depots.filter((d) => !d.online);
  const activeOrders = orders.filter((o) => o.status === 'IN_TRANSIT' || o.status === 'REROUTED');
  const blockedOrders = orders.filter((o) => o.status === 'BLOCKED');
  const stormForecast = forecastIncomingCorridorHazards(
    state.nodes,
    edges,
    state.weatherCells,
    15
  ).slice(0, 4);

  const headline =
    blockedOrders.length > 0
      ? `ALERT: ${blockedOrders.length} Relief Order(s) Impeded — ${metrics.fulfillmentRatePct}% Overall Fulfillment`
      : metrics.fulfillmentRatePct >= 85
        ? `NOMINAL RELIEF OPS: ${metrics.fulfillmentRatePct}% Fulfillment Achieved Across ${hubs.length} Hubs`
        : `ACTIVE SWARM COORDINATION: ${metrics.activeConvoys} Convoys En Route (${metrics.fulfillmentRatePct}% Fulfilled)`;

  const topHub = criticalHubs[0];
  const topNeedEntry = topHub
    ? (Object.entries(topHub.needs) as [SupplyType, number][])
        .filter(([, q]) => q > 0)
        .sort((a, b) => b[1] - a[1])[0]
    : undefined;

  let summary = `Mission ${state.scenarioName} at ${state.simTimeLabel}. `;
  summary += `${metrics.totalUnitsDelivered} of ${metrics.totalUnitsNeeded} relief units delivered (${metrics.populationServed.toLocaleString()}/${metrics.totalPopulation.toLocaleString()} citizens covered). `;
  summary += `${activeOrders.length} active missions underway with ${metrics.avgDeliveryEtaMin}m average ETA and ${metrics.reroutesExecuted} dynamic hazard reroutes executed. `;

  if (question && question.trim().length > 0) {
    const q = question.toLowerCase();
    if (q.includes('route') || q.includes('road') || q.includes('weather') || q.includes('flood')) {
      summary += `Route Integrity is ${metrics.safeRouteIntegrityPct}% (${blockedCorridors.length} blocked, ${metrics.cautionEdges} caution segments). `;
    } else if (q.includes('supply') || q.includes('stock') || q.includes('depot') || q.includes('shortage')) {
      const onlineCount = depots.filter((d) => d.online).length;
      summary += `${onlineCount}/${depots.length} regional depots online. `;
    } else if (q.includes('vehicle') || q.includes('fleet') || q.includes('uav') || q.includes('truck')) {
      const uavs = vehicles.filter((v) => v.canFly).length;
      summary += `Fleet telemetry: ${metrics.activeConvoys} en route, ${metrics.idleVehicles} standby (${uavs} cargo UAVs available for air-corridor bypass). `;
    }
  }

  const onlineDepot = depots.find((d) => d.online);
  const standbyUav = vehicles.find((v) => v.canFly && v.status === 'IDLE');
  const routeComp =
    topHub && onlineDepot
      ? computeRouteComparison(
          state.nodes,
          edges,
          vehicles,
          onlineDepot.nodeId,
          topHub.nodeId,
          standbyUav?.id
        )
      : null;

  const risks: string[] = [];
  if (topHub && topNeedEntry) {
    risks.push(
      `${topHub.name} has ${topHub.depletionHoursLeft}h reserve remaining; highest deficit is ${topNeedEntry[1]} ${SUPPLY_META[topNeedEntry[0]].unit} of ${SUPPLY_META[topNeedEntry[0]].label}.`
    );
  }
  if (stormForecast.length > 0) {
    const nextStorm = stormForecast[0];
    risks.push(
      `15-Tick Storm Look-Ahead: Corridor ${nextStorm.from}↔${nextStorm.to} projected ${nextStorm.projectedStatus} in +${nextStorm.etaTicks} ticks (${nextStorm.hazardName}).`
    );
  }
  if (blockedCorridors.length > 0) {
    risks.push(
      `${blockedCorridors.length} ground corridor(s) severed: ${blockedCorridors
        .slice(0, 3)
        .map((e) => `${e.from}↔${e.to} (${e.hazardReason ?? 'Blocked'})`)
        .join('; ')}.`
    );
  }
  if (isolatedNodes.length > 0) {
    risks.push(
      `Ground isolation detected at ${isolatedNodes.map((n) => n.name).join(', ')} — air-corridor UAVs or amphibious craft required.`
    );
  }
  if (offlineDepots.length > 0) {
    risks.push(`Supplier outage at ${offlineDepots.map((d) => d.name).join(', ')}.`);
  }
  if (risks.length === 0) {
    risks.push('No unmitigated corridor failures detected; weather cells remain continuously tracked by SENTINEL-WX.');
  }

  const recommendations: string[] = [];
  if (routeComp && onlineDepot && topHub) {
    const uavDelta =
      routeComp.safeRoute.reachable && routeComp.uavRoute.reachable
        ? Math.max(0, routeComp.safeRoute.etaMinutes - routeComp.uavRoute.etaMinutes)
        : 0;
    const vehicleLabel = standbyUav?.callsign ?? routeComp.vehicleCallsign;
    recommendations.push(
      `Dispatch (${vehicleLabel} -> ${onlineDepot.name} -> ${topHub.name}): Safe A* ETA ${
        routeComp.safeRoute.reachable ? `${routeComp.safeRoute.etaMinutes}m` : 'BLOCKED'
      } (${routeComp.safeRoute.safetyScore}% safety) vs UAV airlift ${routeComp.uavRoute.etaMinutes}m${
        uavDelta > 0 ? ` (${uavDelta}m faster)` : ''
      }.`
    );
  }
  if (isolatedNodes.length > 0 || blockedCorridors.length >= 4) {
    recommendations.push(
      'Prioritize CARGO_UAV and AMPHIBIOUS_CRAFT dispatches for coastal/ridge clinics with severed ground bridges.'
    );
  }
  if (blockedOrders.length > 0) {
    recommendations.push(
      'Check offline depots or inject relief stock / clear collapsed corridor overrides if ground access is restored.'
    );
  }
  if (state.pendingDecisions.length > 0) {
    recommendations.push(
      `${state.pendingDecisions.length} supervised dispatch decision(s) awaiting operator approval in the Swarm Queue.`
    );
  }
  recommendations.push(
    'Maintain AUTONOMOUS mode during fast-moving storm fronts so PATHFINDER-NAV executes sub-second mid-transit detours.'
  );

  return {
    mode: 'SWARM_SYNTHESIS',
    generatedAt: state.simTimeLabel,
    headline,
    summary,
    risks,
    recommendations,
    stormForecast,
  };
}

export async function generateBriefing(
  state: SimulationState,
  question?: string,
  apiKey?: string
): Promise<BriefingResponse> {
  const stormForecast = forecastIncomingCorridorHazards(
    state.nodes,
    state.edges,
    state.weatherCells,
    15
  ).slice(0, 4);
  const parsed = await generateGeminiBriefingJson(state, question, apiKey);
  if (!parsed) {
    return buildDeterministicBriefing(state, question);
  }

  return {
    mode: 'GEMINI_AI',
    generatedAt: state.simTimeLabel,
    headline: parsed.headline,
    summary: parsed.summary,
    risks: parsed.risks.slice(0, 4),
    recommendations: parsed.recommendations.slice(0, 4),
    stormForecast,
  };
}
