import type { SimulationState } from '@shared/types';

export interface SimulationDeltaPayload {
  kind: 'delta';
  scenarioId: SimulationState['scenarioId'];
  tick: number;
  simTimeLabel: string;
  running: boolean;
  speedMultiplier: SimulationState['speedMultiplier'];
  autonomyMode: SimulationState['autonomyMode'];
  metrics: SimulationState['metrics'];
  vehicles: SimulationState['vehicles'];
  edges: SimulationState['edges'];
  hubs: SimulationState['hubs'];
  depots: SimulationState['depots'];
  weatherCells: SimulationState['weatherCells'];
  orders: SimulationState['orders'];
  pendingDecisions: SimulationState['pendingDecisions'];
  newMessages: SimulationState['messages'];
  telemetry: SimulationState['telemetry'];
}

/**
 * Merges either a full SimulationState snapshot or a compact SSE delta frame
 * into the active client state without allocating redundant graph arrays.
 */
export function applySimulationStreamPayload(
  prev: SimulationState | null,
  parsed: SimulationState | SimulationDeltaPayload
): SimulationState | null {
  if (!('kind' in parsed) || parsed.kind !== 'delta') {
    return parsed as SimulationState;
  }
  if (!prev || prev.scenarioId !== parsed.scenarioId) {
    return prev;
  }

  const seenIds = new Set(prev.messages.map((m) => m.id));
  const mergedMessages = [
    ...parsed.newMessages.filter((m) => !seenIds.has(m.id)),
    ...prev.messages,
  ].slice(0, 80);

  return {
    ...prev,
    tick: parsed.tick,
    simTimeLabel: parsed.simTimeLabel,
    running: parsed.running,
    speedMultiplier: parsed.speedMultiplier,
    autonomyMode: parsed.autonomyMode,
    metrics: parsed.metrics,
    vehicles: parsed.vehicles,
    edges: parsed.edges,
    hubs: parsed.hubs,
    depots: parsed.depots,
    weatherCells: parsed.weatherCells,
    orders: parsed.orders,
    pendingDecisions: parsed.pendingDecisions,
    messages: mergedMessages,
    telemetry: parsed.telemetry,
  };
}
