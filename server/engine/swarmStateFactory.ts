import {
  AgentId,
  MessageType,
  ReplayFrame,
  ScenarioId,
  SimulationState,
  SwarmMessage,
} from '../../shared/types';
import { buildScenario } from '../../shared/scenarios';
import { buildSyntheticWeather } from './weatherIntegration';
import { buildSyntheticSatelliteTelemetry } from './satelliteIntegration';
import {
  buildFallbackIndiaGovTelemetry,
  computeNavicConstellationStatus,
} from './geoNavIntegrations';

/** Builds a clean initial SimulationState seeded with scenario topology and telemetry. */
export function buildInitialSimulationState(scenarioId: ScenarioId): SimulationState {
  const bp = buildScenario(scenarioId);
  const agentActionsCount: Record<AgentId, number> = {
    'SENTINEL-WX': 0,
    'BROKER-INV': 0,
    'PATHFINDER-NAV': 0,
    'DISPATCH-FLT': 0,
    'ORCHESTRATOR-CMD': 0,
  };

  const initialWeather = buildSyntheticWeather(bp.geoAnchor);
  return {
    scenarioId: bp.id,
    scenarioName: bp.name,
    geoAnchor: bp.geoAnchor,
    liveWeather: initialWeather,
    satelliteTelemetry: buildSyntheticSatelliteTelemetry(bp.geoAnchor, initialWeather),
    navicTelemetry: computeNavicConstellationStatus(bp.geoAnchor),
    indiaGovTelemetry: buildFallbackIndiaGovTelemetry(bp.geoAnchor),
    tick: 0,
    simTimeLabel: 'T+00:00',
    running: true,
    speedMultiplier: 1,
    autonomyMode: 'AUTONOMOUS',
    nodes: bp.nodes,
    edges: bp.edges,
    weatherCells: bp.weatherCells,
    depots: bp.depots,
    hubs: bp.hubs,
    vehicles: bp.vehicles,
    orders: [],
    messages: [],
    pendingDecisions: [],
    telemetry: [],
    metrics: {
      fulfillmentRatePct: 0,
      totalUnitsNeeded: 0,
      totalUnitsDelivered: 0,
      activeConvoys: 0,
      idleVehicles: bp.vehicles.length,
      safeRouteIntegrityPct: 100,
      blockedEdges: 0,
      cautionEdges: 0,
      totalEdges: bp.edges.length,
      avgDeliveryEtaMin: 0,
      reroutesExecuted: 0,
      populationServed: 0,
      totalPopulation: bp.hubs.reduce((s, h) => s + h.population, 0),
      agentActionsCount,
    },
  };
}

/** Captures a compact snapshot frame of weather and vehicles for timeline replay. */
export function buildReplayFrame(state: SimulationState): ReplayFrame {
  return {
    tick: state.tick,
    simTimeLabel: state.simTimeLabel,
    headlineEvent: state.messages[0]?.title ?? 'Swarm Active',
    fulfillmentPct: state.metrics.fulfillmentRatePct,
    activeConvoys: state.metrics.activeConvoys,
    blockedEdges: state.metrics.blockedEdges,
    weatherCells: state.weatherCells
      .filter((w) => w.active)
      .map((w) => ({ id: w.id, x: Math.round(w.x), y: Math.round(w.y), radius: w.radius })),
    vehicles: state.vehicles.map((v) => ({
      id: v.id,
      callsign: v.callsign,
      x: Math.round(v.x),
      y: Math.round(v.y),
      status: v.status,
    })),
  };
}

/** Formats simulation tick count into T+HH:MM mission clock label. */
export function formatSimTimeLabel(tick: number): string {
  const totalMinutes = tick * 2;
  const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `T+${hh}:${mm}`;
}

/** Appends a bounded swarm audit log message and increments agent action telemetry. */
export function appendSwarmLogMessage(
  state: SimulationState,
  msgId: string,
  from: AgentId | 'OPERATOR',
  to: AgentId | 'ALL',
  type: MessageType,
  severity: SwarmMessage['severity'],
  title: string,
  detail: string,
  extra: { relatedOrderId?: string; relatedVehicleId?: string } = {}
): void {
  if (from !== 'OPERATOR') {
    state.metrics.agentActionsCount[from] = (state.metrics.agentActionsCount[from] ?? 0) + 1;
  }
  const msg: SwarmMessage = {
    id: msgId,
    tick: state.tick,
    timestamp: state.simTimeLabel,
    from,
    to,
    type,
    severity,
    title,
    detail,
    ...extra,
  };
  state.messages.unshift(msg);
  if (state.messages.length > 140) {
    state.messages.length = 140;
  }
}
