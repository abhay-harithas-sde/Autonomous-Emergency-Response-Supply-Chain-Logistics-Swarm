import {
  AgentId,
  AutonomyMode,
  IndiaGovTelemetry,
  LiveSatelliteTelemetry,
  LiveWeatherTelemetry,
  MessageType,
  PriorityLevel,
  ReliefOrder,
  ReplayFrame,
  ScenarioId,
  SimulationState,
  SUPPLY_META,
  SupplyType,
  SwarmMessage,
} from '../../shared/types';
import { buildScenario } from '../../shared/scenarios';
import { buildSyntheticWeather } from './weatherIntegration';
import { buildSyntheticSatelliteTelemetry } from './satelliteIntegration';
import {
  buildFallbackIndiaGovTelemetry,
  computeNavicConstellationStatus,
} from './geoNavIntegrations';
import { advanceWeatherCellsInPlace, evaluateNetworkHazards } from './swarmHazards';
import { computeMetricsSnapshot } from './swarmMetrics';
import { applyChaosDisruption, type ChaosDisruptionEvent } from './swarmChaos';
import {
  approvePendingDispatch,
  executeDispatchCycle,
  rejectPendingDispatch,
} from './swarmDispatch';
import { advanceAllVehicles, executeVehicleCommand } from './swarmKinematics';
import {
  computeRouteComparison,
  generateOrdersFromHubDeficits,
  PRIORITY_RANK,
} from './swarmPlanner';

export class SwarmSimulationEngine {
  private state: SimulationState;
  private idCounter = 1;
  private listeners = new Set<(state: SimulationState) => void>();
  private replayFrames: ReplayFrame[] = [];

  constructor(initialScenario: ScenarioId = 'coastal-cyclone') {
    this.state = this.createInitialState(initialScenario);
    this.bootstrapInitialTriage();
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  private formatSimTime(tick: number): string {
    const totalMinutes = tick * 2; // 1 tick = 2 simulated minutes
    const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `T+${hh}:${mm}`;
  }

  private createInitialState(scenarioId: ScenarioId): SimulationState {
    const bp = buildScenario(scenarioId);
    const agentActionsCount: Record<AgentId, number> = {
      'SENTINEL-WX': 0,
      'BROKER-INV': 0,
      'PATHFINDER-NAV': 0,
      'DISPATCH-FLT': 0,
      'ORCHESTRATOR-CMD': 0,
    };

    const initialWeather = buildSyntheticWeather(bp.geoAnchor);
    const initialState: SimulationState = {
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

    return initialState;
  }

  private logMessage(
    from: AgentId | 'OPERATOR',
    to: AgentId | 'ALL',
    type: MessageType,
    severity: SwarmMessage['severity'],
    title: string,
    detail: string,
    extra: { relatedOrderId?: string; relatedVehicleId?: string } = {}
  ): void {
    if (from !== 'OPERATOR') {
      this.state.metrics.agentActionsCount[from] =
        (this.state.metrics.agentActionsCount[from] ?? 0) + 1;
    }
    const msg: SwarmMessage = {
      id: this.nextId('MSG'),
      tick: this.state.tick,
      timestamp: this.state.simTimeLabel,
      from,
      to,
      type,
      severity,
      title,
      detail,
      ...extra,
    };
    this.state.messages.unshift(msg);
    if (this.state.messages.length > 140) {
      this.state.messages.length = 140;
    }
  }

  private bootstrapInitialTriage(): void {
    this.evaluateWeatherImpact(false);
    this.logMessage(
      'ORCHESTRATOR-CMD',
      'ALL',
      'SYSTEM',
      'info',
      `Swarm Activated: ${this.state.scenarioName}`,
      `5 specialized agents online. Monitoring ${this.state.depots.length} regional depots, ${this.state.hubs.length} relief hubs, and ${this.state.vehicles.length} heterogeneous assets.`
    );
    this.generateOrdersFromHubs();
    this.runDispatchCycle();
    this.recomputeMetrics(true);
    this.recordReplayFrame();
  }

  public getReplayFrames(): ReplayFrame[] {
    return structuredClone(this.replayFrames);
  }

  private recordReplayFrame(): void {
    const frame: ReplayFrame = {
      tick: this.state.tick,
      simTimeLabel: this.state.simTimeLabel,
      headlineEvent: this.state.messages[0]?.title ?? 'Swarm Active',
      fulfillmentPct: this.state.metrics.fulfillmentRatePct,
      activeConvoys: this.state.metrics.activeConvoys,
      blockedEdges: this.state.metrics.blockedEdges,
      weatherCells: this.state.weatherCells
        .filter((w) => w.active)
        .map((w) => ({ id: w.id, x: Math.round(w.x), y: Math.round(w.y), radius: w.radius })),
      vehicles: this.state.vehicles.map((v) => ({
        id: v.id,
        callsign: v.callsign,
        x: Math.round(v.x),
        y: Math.round(v.y),
        status: v.status,
      })),
    };
    this.replayFrames.push(frame);
    if (this.replayFrames.length > 60) {
      this.replayFrames.shift();
    }
  }

  public subscribe(listener: (state: SimulationState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getState();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  public getState(): SimulationState {
    return structuredClone(this.state);
  }

  public resetScenario(scenarioId: ScenarioId): SimulationState {
    this.idCounter = 1;
    this.replayFrames = [];
    const prevMode = this.state.autonomyMode;
    this.state = this.createInitialState(scenarioId);
    this.state.autonomyMode = prevMode;
    this.bootstrapInitialTriage();
    this.emit();
    return this.getState();
  }

  public setRunning(running: boolean): SimulationState {
    this.state.running = running;
    this.emit();
    return this.getState();
  }

  public setSpeed(speed: 1 | 2 | 5): SimulationState {
    this.state.speedMultiplier = speed;
    this.emit();
    return this.getState();
  }

  public setAutonomyMode(mode: AutonomyMode): SimulationState {
    this.state.autonomyMode = mode;
    this.logMessage(
      'OPERATOR',
      'ORCHESTRATOR-CMD',
      'SYSTEM',
      'info',
      `Autonomy Mode → ${mode}`,
      mode === 'SUPERVISED'
        ? 'Human-in-the-Loop enabled: critical & hazardous dispatches require operator approval.'
        : 'Full Swarm Autonomy enabled: agents execute sourcing, routing, and reroutes autonomously.'
    );
    if (mode === 'AUTONOMOUS' && this.state.pendingDecisions.length > 0) {
      for (const dec of [...this.state.pendingDecisions]) {
        this.approveDecision(dec.id, true);
      }
    }
    this.emit();
    return this.getState();
  }

  public step(ticks = 1): SimulationState {
    for (let i = 0; i < ticks; i++) {
      this.advanceOneTick();
    }
    this.emit();
    return this.getState();
  }

  public advanceIfRunning(): void {
    if (!this.state.running) return;
    this.step(this.state.speedMultiplier);
  }

  private advanceOneTick(): void {
    this.state.tick += 1;
    this.state.simTimeLabel = this.formatSimTime(this.state.tick);

    // 1. Weather Sentinel updates moving storm cells & road statuses
    this.advanceWeatherCells();
    this.evaluateWeatherImpact(true);

    // 2. Check active vehicles for blocked edges ahead & move them
    this.advanceVehicles();

    // 3. Periodically triage any remaining unmet hub needs & dispatch idle assets
    if (this.state.tick % 2 === 0) {
      this.generateOrdersFromHubs();
      this.runDispatchCycle();
    }

    // 4. Slow hub depletion countdown & proactive threat escalation
    for (const hub of this.state.hubs) {
      const remainingNeed = Object.values(hub.needs).reduce((a, b) => a + b, 0);
      if (remainingNeed > 0) {
        hub.depletionHoursLeft = Math.max(0.2, Math.round((hub.depletionHoursLeft - 0.033) * 10) / 10);
        if (hub.depletionHoursLeft <= 2.0 && hub.priority !== 'CRITICAL') {
          hub.priority = 'CRITICAL';
          this.logMessage(
            'ORCHESTRATOR-CMD',
            'ALL',
            'TRIAGE_DECISION',
            'critical',
            `Priority Escalated: ${hub.name}`,
            `${hub.name} dropped to ${hub.depletionHoursLeft}h reserve with ${remainingNeed} units needed. Escalated to CRITICAL.`
          );
        }
      }
    }

    // 5. Pre-stage idle UAVs back to their home airstrip/depot for rapid air-bridge readiness
    if (this.state.tick % 4 === 0) {
      for (const v of this.state.vehicles) {
        if (v.canFly && v.status === 'IDLE') {
          const homeDepot = this.state.depots.find((d) => d.id === v.homeDepotId && d.online);
          const homeNode = homeDepot
            ? this.state.nodes.find((n) => n.id === homeDepot.nodeId)
            : undefined;
          if (homeNode && v.currentNodeId !== homeNode.id) {
            v.currentNodeId = homeNode.id;
            v.x = homeNode.x;
            v.y = homeNode.y;
            v.fuelPct = 100;
            this.logMessage(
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

    this.recomputeMetrics(this.state.tick % 3 === 0);
    this.recordReplayFrame();
  }

  private advanceWeatherCells(): void {
    advanceWeatherCellsInPlace(this.state.weatherCells);
  }

  private evaluateWeatherImpact(announceChanges: boolean): void {
    const { newlyBlocked, newlyCleared } = evaluateNetworkHazards(
      this.state.nodes,
      this.state.edges,
      this.state.weatherCells
    );

    if (announceChanges && newlyBlocked.length > 0) {
      const sample = newlyBlocked
        .slice(0, 2)
        .map((e) => `${e.from}↔${e.to} (${e.hazardReason})`)
        .join('; ');
      this.logMessage(
        'SENTINEL-WX',
        'PATHFINDER-NAV',
        'HAZARD_ALERT',
        'critical',
        `${newlyBlocked.length} Corridor(s) Severed`,
        `Weather/hazard threshold exceeded: ${sample}. Requesting immediate convoy path re-evaluation.`
      );
    }
    if (announceChanges && newlyCleared.length > 0) {
      this.logMessage(
        'SENTINEL-WX',
        'PATHFINDER-NAV',
        'HAZARD_ALERT',
        'info',
        `${newlyCleared.length} Corridor(s) Reopened`,
        `Floodwaters receded along ${newlyCleared.map((e) => `${e.from}↔${e.to}`).join(', ')}.`
      );
    }
  }

  private generateOrdersFromHubs(): void {
    const generated = generateOrdersFromHubDeficits(this.state, (prefix) => this.nextId(prefix));
    if (generated.length > 0) {
      this.state.orders.push(...generated);
    }
  }

  private runDispatchCycle(): void {
    executeDispatchCycle(
      this.state,
      (prefix) => this.nextId(prefix),
      (...args) => this.logMessage(...args)
    );
  }

  public approveDecision(decisionId: string, silent = false): SimulationState {
    approvePendingDispatch(this.state, decisionId, silent, (...args) => this.logMessage(...args));
    this.emit();
    return this.getState();
  }

  public rejectDecision(decisionId: string): SimulationState {
    rejectPendingDispatch(this.state, decisionId, (...args) => this.logMessage(...args));
    this.emit();
    return this.getState();
  }

  private advanceVehicles(): void {
    advanceAllVehicles(this.state, (...args) => this.logMessage(...args));
  }

  public createManualOrder(input: {
    hubId: string;
    supply: SupplyType;
    quantity: number;
    priority: PriorityLevel;
  }): SimulationState {
    const hub = this.state.hubs.find((h) => h.id === input.hubId);
    if (!hub) return this.getState();

    hub.needs[input.supply] += input.quantity;
    if (PRIORITY_RANK[input.priority] > PRIORITY_RANK[hub.priority]) {
      hub.priority = input.priority;
    }

    const order: ReliefOrder = {
      id: this.nextId('ORD'),
      hubId: hub.id,
      hubName: hub.name,
      supply: input.supply,
      quantity: input.quantity,
      fulfilledQuantity: 0,
      priority: input.priority,
      status: 'PENDING_TRIAGE',
      rerouteCount: 0,
      createdAtTick: this.state.tick,
      reasoning: `Operator priority request: ${input.quantity} ${SUPPLY_META[input.supply].unit} of ${SUPPLY_META[input.supply].label}.`,
    };
    this.state.orders.unshift(order);

    this.logMessage(
      'OPERATOR',
      'ORCHESTRATOR-CMD',
      'TRIAGE_DECISION',
      input.priority === 'CRITICAL' ? 'critical' : 'info',
      `Manual Relief Order ${order.id}`,
      `Requested ${input.quantity} ${SUPPLY_META[input.supply].unit} of ${SUPPLY_META[input.supply].short} for ${hub.name} [${input.priority}].`,
      { relatedOrderId: order.id }
    );

    this.runDispatchCycle();
    this.recomputeMetrics(true);
    this.emit();
    return this.getState();
  }

  public injectChaosEvent(event: ChaosDisruptionEvent): SimulationState {
    applyChaosDisruption(this.state, event, {
      nextId: (prefix) => this.nextId(prefix),
      log: (...args) => this.logMessage(...args),
      evaluateWeatherImpact: (announce) => this.evaluateWeatherImpact(announce),
      generateOrdersFromHubs: () => this.generateOrdersFromHubs(),
    });
    this.runDispatchCycle();
    this.recomputeMetrics(true);
    this.emit();
    return this.getState();
  }

  public applyLiveWeather(telemetry: LiveWeatherTelemetry, announce = true): SimulationState {
    this.state.liveWeather = telemetry;
    // Calibrate active weather cell wind/rainfall with real-world atmospheric reading
    if (telemetry.source === 'OPEN_METEO_API' && this.state.weatherCells.length > 0) {
      const lead = this.state.weatherCells[0];
      lead.windKmh = Math.max(lead.windKmh, Math.round(telemetry.windGustsKmh));
      if (telemetry.precipitationMm > 5) {
        lead.rainfallMmHr = Math.max(lead.rainfallMmHr, Math.round(telemetry.precipitationMm * 10));
      }
    }
    if (announce) {
      this.logMessage(
        'SENTINEL-WX',
        'ALL',
        'HAZARD_ALERT',
        telemetry.source === 'OPEN_METEO_API' ? 'info' : 'warning',
        `Live Atmospheric Sync (${telemetry.source === 'OPEN_METEO_API' ? 'Live Feed' : 'Model'})`,
        `${telemetry.regionLabel} [${telemetry.lat}°N, ${telemetry.lng}°E]: ${telemetry.weatherLabel}, ${telemetry.temperatureC}°C, wind ${telemetry.windSpeedKmh} km/h (gusts ${telemetry.windGustsKmh} km/h), precip ${telemetry.precipitationMm} mm.`
      );
    }
    this.evaluateWeatherImpact(true);
    this.recomputeMetrics(false);
    this.emit();
    return this.getState();
  }

  public applyLiveSatellite(sat: LiveSatelliteTelemetry, announce = true): SimulationState {
    this.state.satelliteTelemetry = sat;
    if (announce) {
      this.logMessage(
        'SENTINEL-WX',
        'ALL',
        'HAZARD_ALERT',
        sat.uplinkStatus === 'CONNECTED' ? 'info' : 'warning',
        `Orbital Satellite Telemetry (${sat.uplinkStatus})`,
        `${sat.passLabel}: Cloud ${sat.cloudCoverPct}%, UAV visibility ${sat.uavVisibilityKm} km, ${sat.activeGlobalEvents} global active events, ${sat.nearbySeismicCount} regional seismic sensors.`
      );
    }
    this.emit();
    return this.getState();
  }

  public applyIndiaGovAlerts(indiaGov: IndiaGovTelemetry, announce = true): SimulationState {
    this.state.indiaGovTelemetry = indiaGov;
    this.state.navicTelemetry = computeNavicConstellationStatus(this.state.geoAnchor);
    if (announce && indiaGov.alerts.length > 0) {
      const top = indiaGov.alerts[0];
      this.logMessage(
        'SENTINEL-WX',
        'ALL',
        'HAZARD_ALERT',
        indiaGov.sachetSource === 'NDMA_SACHET_LIVE' ? 'info' : 'warning',
        `India Govt SACHET CAP (${indiaGov.sachetSource === 'NDMA_SACHET_LIVE' ? 'LIVE' : 'STANDBY'})`,
        `${top.disasterType} [${top.severity}] — ${top.areaDescription}: ${top.warningMessage.slice(0, 140)}`
      );
    }
    this.emit();
    return this.getState();
  }

  public toggleDepot(depotId: string): SimulationState {
    const depot = this.state.depots.find((d) => d.id === depotId);
    if (!depot) return this.getState();
    depot.online = !depot.online;
    this.logMessage(
      'OPERATOR',
      'BROKER-INV',
      'INVENTORY_BID',
      depot.online ? 'success' : 'critical',
      `${depot.name} → ${depot.online ? 'ONLINE' : 'OFFLINE'}`,
      depot.online
        ? `Restored regional supply operations at ${depot.name}.`
        : `Operator took ${depot.name} offline; BROKER-INV rerouting sourcing to backup depots.`
    );
    this.runDispatchCycle();
    this.recomputeMetrics(false);
    this.emit();
    return this.getState();
  }

  public toggleEdge(edgeId: string): SimulationState {
    const edge = this.state.edges.find((e) => e.id === edgeId);
    if (!edge || edge.roadType === 'AIR_CORRIDOR') return this.getState();
    if (edge.status === 'BLOCKED') {
      edge.manuallyBlocked = false;
      edge.status = 'OPEN';
      edge.hazardReason = undefined;
      edge.trafficFactor = 1.0;
      this.logMessage(
        'OPERATOR',
        'PATHFINDER-NAV',
        'HAZARD_ALERT',
        'success',
        `Corridor Reopened: ${edge.from}↔${edge.to}`,
        `Operator cleared blockage on ${edge.id}; PATHFINDER-NAV may resume ground routing.`
      );
      this.evaluateWeatherImpact(false);
    } else {
      return this.injectChaosEvent({ type: 'BRIDGE_COLLAPSE', edgeId });
    }
    this.runDispatchCycle();
    this.recomputeMetrics(false);
    this.emit();
    return this.getState();
  }

  public vehicleAction(vehicleId: string, action: 'REFUEL' | 'RECALL'): SimulationState {
    executeVehicleCommand(this.state, vehicleId, action, (...args) => this.logMessage(...args));
    this.recomputeMetrics(false);
    this.emit();
    return this.getState();
  }

  /** Compares safe A* routing against unconstrained direct paths and UAV airlift. */
  public analyzeRoute(fromNodeId: string, toNodeId: string, vehicleId?: string) {
    return computeRouteComparison(
      this.state.nodes,
      this.state.edges,
      this.state.vehicles,
      fromNodeId,
      toNodeId,
      vehicleId
    );
  }

  private recomputeMetrics(recordTelemetry: boolean): void {
    const { metrics, telemetryPoint } = computeMetricsSnapshot(this.state, recordTelemetry);
    this.state.metrics = metrics;
    if (telemetryPoint) {
      this.state.telemetry.push(telemetryPoint);
      if (this.state.telemetry.length > 40) {
        this.state.telemetry.shift();
      }
    }
  }
}
