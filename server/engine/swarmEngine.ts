import {
  AgentId,
  AutonomyMode,
  IndiaGovTelemetry,
  LiveSatelliteTelemetry,
  LiveWeatherTelemetry,
  MapNode,
  MessageType,
  PendingDecision,
  PriorityLevel,
  ReliefOrder,
  ReplayFrame,
  RoadEdge,
  ScenarioId,
  SimulationState,
  SUPPLY_META,
  SupplyType,
  SwarmMessage,
  SupplierDepot,
  Vehicle,
  WeatherCell,
  WeatherHazardType,
} from '../../shared/types';
import { buildScenario } from '../../shared/scenarios';
import { canVehicleUseEdge, findOptimalRoute } from './pathfinder';
import { buildSyntheticWeather } from './weatherIntegration';
import { buildSyntheticSatelliteTelemetry } from './satelliteIntegration';
import {
  buildFallbackIndiaGovTelemetry,
  computeNavicConstellationStatus,
} from './geoNavIntegrations';

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  CRITICAL: 3,
  HIGH: 2,
  MODERATE: 1,
};

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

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
    for (const cell of this.state.weatherCells) {
      if (!cell.active) continue;
      cell.x += cell.vx;
      cell.y += cell.vy;
      if (cell.x < 140 || cell.x > 910) cell.vx *= -1;
      if (cell.y < 80 || cell.y > 570) cell.vy *= -1;
    }
  }

  private evaluateWeatherImpact(announceChanges: boolean): void {
    const nodeMap = new Map(this.state.nodes.map((n) => [n.id, n]));
    const newlyBlocked: RoadEdge[] = [];
    const newlyCleared: RoadEdge[] = [];

    for (const edge of this.state.edges) {
      if (edge.roadType === 'AIR_CORRIDOR') {
        edge.status = 'OPEN';
        edge.trafficFactor = 1.0;
        continue;
      }

      if (edge.manuallyBlocked) {
        edge.status = 'BLOCKED';
        edge.trafficFactor = 4.0;
        continue;
      }

      const n1 = nodeMap.get(edge.from);
      const n2 = nodeMap.get(edge.to);
      if (!n1 || !n2) continue;

      let maxImpact = 0;
      let worstCell: WeatherCell | null = null;

      for (const cell of this.state.weatherCells) {
        if (!cell.active) continue;
        const dist = pointToSegmentDist(cell.x, cell.y, n1.x, n1.y, n2.x, n2.y);
        if (dist <= cell.radius * 1.15) {
          const proximity = Math.max(0, 1 - dist / (cell.radius * 1.15));
          const impact = proximity * (cell.severity / 5) * (0.45 + edge.floodRisk * 0.75);
          if (impact > maxImpact) {
            maxImpact = impact;
            worstCell = cell;
          }
        }
      }

      const prevStatus = edge.status;
      if (maxImpact >= 0.42 && worstCell) {
        edge.status = 'BLOCKED';
        edge.trafficFactor = 3.5;
        edge.hazardReason =
          worstCell.type === 'LANDSLIDE_ZONE'
            ? `Rockslide (${worstCell.name})`
            : worstCell.type === 'AFTERSHOCK_ZONE'
              ? `Seismic Damage (${worstCell.name})`
              : `Flooded ${edge.roadType === 'BRIDGE' ? 'Bridge' : 'Roadway'} (${worstCell.rainfallMmHr}mm/hr)`;
        if (prevStatus !== 'BLOCKED') newlyBlocked.push(edge);
      } else if (maxImpact >= 0.18 && worstCell) {
        edge.status = 'CAUTION';
        edge.trafficFactor = 1.55;
        edge.hazardReason = `High wind/water runoff (${worstCell.windKmh} km/h)`;
      } else {
        edge.status = 'OPEN';
        edge.trafficFactor = 1.0;
        edge.hazardReason = undefined;
        if (prevStatus === 'BLOCKED') newlyCleared.push(edge);
      }
    }

    // Update node isolation status
    for (const node of this.state.nodes) {
      const incidentGround = this.state.edges.filter(
        (e) => e.roadType !== 'AIR_CORRIDOR' && (e.from === node.id || e.to === node.id)
      );
      const openGround = incidentGround.filter((e) => e.status !== 'BLOCKED');
      if (incidentGround.length > 0 && openGround.length === 0) {
        node.status = 'ISOLATED';
      } else if (openGround.some((e) => e.status === 'CAUTION')) {
        node.status = 'DEGRADED';
      } else {
        node.status = 'OPERATIONAL';
      }
    }

    if (announceChanges && newlyBlocked.length > 0) {
      const sample = newlyBlocked.slice(0, 2).map((e) => `${e.from}↔${e.to} (${e.hazardReason})`).join('; ');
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
    // Avoid flooding the queue: keep active orders manageable and focused on unmet hub deficits
    const supplyTypes: SupplyType[] = [
      'COLD_CHAIN_MEDS',
      'MEDICAL_KITS',
      'GENERATORS',
      'CLEAN_WATER',
      'MRE_RATIONS',
      'SHELTER_TARPS',
    ];

    const sortedHubs = [...this.state.hubs].sort((a, b) => {
      const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (pDiff !== 0) return pDiff;
      return a.depletionHoursLeft - b.depletionHoursLeft;
    });

    for (const hub of sortedHubs) {
      for (const supply of supplyTypes) {
        const needed = hub.needs[supply];
        if (needed <= 0) continue;

        // Calculate already in-flight / pending quantity for this hub + supply
        const committed = this.state.orders
          .filter(
            (o) =>
              o.hubId === hub.id &&
              o.supply === supply &&
              o.status !== 'DELIVERED' &&
              o.status !== 'BLOCKED'
          )
          .reduce((sum, o) => sum + o.quantity, 0);

        const deficit = needed - committed;
        if (deficit <= 0) continue;

        // Cap chunk size to realistic vehicle batch
        const maxChunk = supply === 'GENERATORS' ? 14 : supply === 'COLD_CHAIN_MEDS' ? 35 : 85;
        const batchQty = Math.min(deficit, maxChunk);

        const order: ReliefOrder = {
          id: this.nextId('ORD'),
          hubId: hub.id,
          hubName: hub.name,
          supply,
          quantity: batchQty,
          fulfilledQuantity: 0,
          priority: hub.priority,
          status: 'PENDING_TRIAGE',
          rerouteCount: 0,
          createdAtTick: this.state.tick,
          reasoning: `Triage queued ${batchQty} ${SUPPLY_META[supply].unit} of ${SUPPLY_META[supply].label} (${hub.depletionHoursLeft}h reserve remaining).`,
        };
        this.state.orders.push(order);

        if (this.state.orders.filter((o) => o.status !== 'DELIVERED').length >= 16) {
          return;
        }
      }
    }
  }

  private runDispatchCycle(): void {
    const pending = this.state.orders
      .filter((o) => o.status === 'PENDING_TRIAGE' || o.status === 'SOURCING' || o.status === 'BLOCKED')
      .sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);

    for (const order of pending) {
      this.processOrder(order);
    }
  }

  private processOrder(order: ReliefOrder): void {
    const hub = this.state.hubs.find((h) => h.id === order.hubId);
    if (!hub) return;

    const meta = SUPPLY_META[order.supply];
    // 1. BROKER-INV: find eligible depots with stock
    const candidateDepots = this.state.depots
      .filter((d) => {
        if (!d.online) return false;
        if (meta.coldChain && !d.coldChainCapable) return false;
        const avail = d.inventory[order.supply] - d.reserved[order.supply];
        return avail > 0;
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
        this.logMessage(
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

    // 2. DISPATCH-FLT + PATHFINDER-NAV: evaluate (depot, idle vehicle) pairs
    const idleVehicles = this.state.vehicles.filter((v) => v.status === 'IDLE');
    if (idleVehicles.length === 0) {
      order.status = 'SOURCING';
      order.reasoning = 'Inventory located; awaiting next available convoy vehicle.';
      return;
    }

    interface CandidatePlan {
      depot: SupplierDepot;
      vehicle: Vehicle;
      allocQty: number;
      fullNodeIds: string[];
      fullEdgeIds: string[];
      etaMinutes: number;
      safetyScore: number;
      score: number;
      blockedShortcutReason?: string;
    }

    let bestPlan: CandidatePlan | null = null;

    for (const depot of candidateDepots) {
      const availStock = depot.inventory[order.supply] - depot.reserved[order.supply];

      for (const vehicle of idleVehicles) {
        if (meta.coldChain && !vehicle.coldChain) continue;
        const maxUnitsByWeight = Math.max(1, Math.floor(vehicle.capacityUnits / meta.weightPerUnit));
        const allocQty = Math.min(order.quantity, availStock, maxUnitsByWeight);
        if (allocQty <= 0) continue;

        // Leg 1: vehicle -> depot (if not already there)
        const leg1 = findOptimalRoute(
          vehicle.currentNodeId,
          depot.nodeId,
          this.state.nodes,
          this.state.edges,
          vehicle
        );
        if (!leg1.reachable) continue;

        // Leg 2: depot -> hub
        const leg2 = findOptimalRoute(
          depot.nodeId,
          hub.nodeId,
          this.state.nodes,
          this.state.edges,
          vehicle
        );
        if (!leg2.reachable) continue;

        // Compare with unconstrained shortest route on leg2 to explain hazard detours
        let blockedShortcutReason: string | undefined;
        if (!vehicle.canFly) {
          const direct = findOptimalRoute(
            depot.nodeId,
            hub.nodeId,
            this.state.nodes,
            this.state.edges,
            vehicle,
            true
          );
          const blockedOnDirect = direct.edgeIds
            .map((eid) => this.state.edges.find((e) => e.id === eid))
            .filter((e): e is RoadEdge => Boolean(e && e.status === 'BLOCKED'));
          if (blockedOnDirect.length > 0) {
            blockedShortcutReason = `Bypassed ${blockedOnDirect[0].from}↔${blockedOnDirect[0].to} (${blockedOnDirect[0].hazardReason ?? 'Blocked'})`;
          }
        }

        const totalEta = leg1.etaMinutes + leg2.etaMinutes;
        const combinedSafety = Math.min(leg1.safetyScore, leg2.safetyScore);
        const fullNodeIds =
          leg1.nodeIds.length > 1
            ? [...leg1.nodeIds.slice(0, -1), ...leg2.nodeIds]
            : [...leg2.nodeIds];
        const fullEdgeIds = [...leg1.edgeIds, ...leg2.edgeIds];

        // Multi-objective score (lower is better)
        const qtyCoveragePenalty = (order.quantity - allocQty) * 0.45;
        const safetyPenalty = (100 - combinedSafety) * 0.85;
        const score = totalEta + safetyPenalty + qtyCoveragePenalty + (1 - depot.reliability) * 20;

        if (!bestPlan || score < bestPlan.score) {
          bestPlan = {
            depot,
            vehicle,
            allocQty,
            fullNodeIds,
            fullEdgeIds,
            etaMinutes: totalEta,
            safetyScore: combinedSafety,
            score,
            blockedShortcutReason,
          };
        }
      }
    }

    if (!bestPlan) {
      order.status = 'BLOCKED';
      order.reasoning = `All ground/air routes from stocked depots to ${hub.name} are currently severed or lack suitable ${meta.coldChain ? 'cold-chain' : 'available'} vehicles.`;
      this.logMessage(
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

    // Reserve inventory & split remainder if depot/vehicle only covers partial batch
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
      const splitRemainder = originalQty - bestPlan.allocQty;
      const splitOrder: ReliefOrder = {
        id: this.nextId('ORD'),
        hubId: hub.id,
        hubName: hub.name,
        supply: order.supply,
        quantity: splitRemainder,
        fulfilledQuantity: 0,
        priority: order.priority,
        status: 'PENDING_TRIAGE',
        rerouteCount: 0,
        createdAtTick: this.state.tick,
        reasoning: `Split-sourcing remainder (${splitRemainder} ${meta.unit}) from secondary depot after ${bestPlan.depot.name} allocated ${bestPlan.allocQty}.`,
      };
      this.state.orders.push(splitOrder);
      this.logMessage(
        'BROKER-INV',
        'ORCHESTRATOR-CMD',
        'INVENTORY_BID',
        'info',
        `Multi-Depot Split Order ${splitOrder.id}`,
        `${bestPlan.depot.name}/${bestPlan.vehicle.callsign} carrying ${bestPlan.allocQty} ${meta.unit}; spawned split order ${splitOrder.id} for remaining ${splitRemainder} ${meta.unit}.`,
        { relatedOrderId: splitOrder.id }
      );
    }

    const routeDesc = `${bestPlan.depot.name} → ${hub.name} via ${bestPlan.fullNodeIds.length} waypoints (${bestPlan.etaMinutes}m ETA, ${bestPlan.safetyScore}% safety)${
      bestPlan.blockedShortcutReason ? `. ${bestPlan.blockedShortcutReason}` : ''
    }`;

    if (
      this.state.autonomyMode === 'SUPERVISED' &&
      (order.priority === 'CRITICAL' || bestPlan.safetyScore < 85)
    ) {
      order.status = 'AWAITING_APPROVAL';
      order.reasoning = `Awaiting operator sign-off: ${routeDesc}`;
      bestPlan.vehicle.status = 'REROUTING'; // hold asset until approved
      bestPlan.vehicle.assignedOrderId = order.id;

      const decision: PendingDecision = {
        id: this.nextId('DEC'),
        createdAtTick: this.state.tick,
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
      this.state.pendingDecisions.push(decision);
      this.logMessage(
        'ORCHESTRATOR-CMD',
        'ALL',
        'TRIAGE_DECISION',
        'warning',
        `Approval Needed: ${order.id}`,
        decision.description,
        { relatedOrderId: order.id, relatedVehicleId: bestPlan.vehicle.id }
      );
      return;
    }

    this.commitDispatch(order, bestPlan.depot, bestPlan.vehicle, bestPlan.fullNodeIds, bestPlan.fullEdgeIds, routeDesc);
  }

  private commitDispatch(
    order: ReliefOrder,
    depot: SupplierDepot,
    vehicle: Vehicle,
    routeNodeIds: string[],
    routeEdgeIds: string[],
    routeDesc: string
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

    this.logMessage(
      'BROKER-INV',
      'DISPATCH-FLT',
      'INVENTORY_BID',
      'info',
      `Stock Allocated: ${order.quantity} ${meta.short}`,
      `${depot.name} committed ${order.quantity} ${meta.unit} of ${meta.label} for ${order.hubName}.`,
      { relatedOrderId: order.id }
    );

    this.logMessage(
      'PATHFINDER-NAV',
      'DISPATCH-FLT',
      'ROUTE_COMPUTED',
      order.blockedShortcutReason ? 'warning' : 'info',
      `Safe Route Locked (${order.routeSafetyScore}% Safety)`,
      routeDesc,
      { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
    );

    this.logMessage(
      'DISPATCH-FLT',
      'ALL',
      'DISPATCH_ORDER',
      'success',
      `Convoy ${vehicle.callsign} Dispatched`,
      `${vehicle.type.replace('_', ' ')} rolling with ${order.quantity} ${meta.unit} → ${order.hubName} (ETA ${order.etaMinutes}m).`,
      { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
    );
  }

  public approveDecision(decisionId: string, silent = false): SimulationState {
    const idx = this.state.pendingDecisions.findIndex((d) => d.id === decisionId);
    if (idx === -1) return this.getState();
    const dec = this.state.pendingDecisions[idx];
    this.state.pendingDecisions.splice(idx, 1);

    const order = this.state.orders.find((o) => o.id === dec.orderId);
    const depot = this.state.depots.find((d) => d.id === dec.proposedDepotId);
    const vehicle = this.state.vehicles.find((v) => v.id === dec.proposedVehicleId);
    if (order && depot && vehicle) {
      if (!silent) {
        this.logMessage(
          'OPERATOR',
          'DISPATCH-FLT',
          'TRIAGE_DECISION',
          'success',
          `Operator Approved ${dec.orderId}`,
          `Authorized ${vehicle.callsign} dispatch to ${order.hubName}.`,
          { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
        );
      }
      this.commitDispatch(
        order,
        depot,
        vehicle,
        dec.proposedRouteNodeIds,
        dec.proposedRouteEdgeIds,
        order.reasoning.replace('Awaiting operator sign-off: ', '')
      );
    }
    this.emit();
    return this.getState();
  }

  public rejectDecision(decisionId: string): SimulationState {
    const idx = this.state.pendingDecisions.findIndex((d) => d.id === decisionId);
    if (idx === -1) return this.getState();
    const dec = this.state.pendingDecisions[idx];
    this.state.pendingDecisions.splice(idx, 1);

    const order = this.state.orders.find((o) => o.id === dec.orderId);
    const depot = this.state.depots.find((d) => d.id === dec.proposedDepotId);
    const vehicle = this.state.vehicles.find((v) => v.id === dec.proposedVehicleId);
    if (order && depot) {
      depot.reserved[order.supply] = Math.max(0, depot.reserved[order.supply] - order.quantity);
      order.status = 'BLOCKED';
      order.reasoning = 'Operator declined proposed dispatch plan.';
    }
    if (vehicle) {
      vehicle.status = 'IDLE';
      vehicle.assignedOrderId = undefined;
    }
    this.logMessage(
      'OPERATOR',
      'ORCHESTRATOR-CMD',
      'TRIAGE_DECISION',
      'warning',
      `Operator Rejected ${dec.orderId}`,
      `Held convoy ${vehicle?.callsign ?? ''} and released depot reservation.`
    );
    this.emit();
    return this.getState();
  }

  private advanceVehicles(): void {
    const nodeMap = new Map(this.state.nodes.map((n) => [n.id, n]));
    const edgeMap = new Map(this.state.edges.map((e) => [e.id, e]));

    for (const vehicle of this.state.vehicles) {
      if (vehicle.status !== 'EN_ROUTE') continue;
      const order = this.state.orders.find((o) => o.id === vehicle.assignedOrderId);
      if (!order) {
        vehicle.status = 'IDLE';
        continue;
      }

      // Check if remaining edges on route became impassable -> trigger dynamic mid-transit reroute!
      const remainingEdges = vehicle.routeEdgeIds.slice(vehicle.routeIndex);
      const hazardAhead = remainingEdges.some((eid) => {
        const edge = edgeMap.get(eid);
        return edge && !canVehicleUseEdge(edge, vehicle, false);
      });

      if (hazardAhead) {
        this.rerouteActiveVehicle(vehicle, order, nodeMap);
        if (vehicle.status !== 'EN_ROUTE') continue;
      }

      if (vehicle.routeIndex >= vehicle.routeEdgeIds.length) {
        this.completeDelivery(vehicle, order);
        continue;
      }

      const currentEdge = edgeMap.get(vehicle.routeEdgeIds[vehicle.routeIndex]);
      const fromNodeId = vehicle.routeNodeIds[vehicle.routeIndex];
      const toNodeId = vehicle.routeNodeIds[vehicle.routeIndex + 1];
      const fromNode = nodeMap.get(fromNodeId);
      const toNode = nodeMap.get(toNodeId);

      if (!currentEdge || !fromNode || !toNode) {
        this.completeDelivery(vehicle, order);
        continue;
      }

      const effectiveSpeedKmh = vehicle.canFly
        ? vehicle.speedKmh
        : Math.min(vehicle.speedKmh, currentEdge.baseSpeedKmh) / Math.max(1, currentEdge.trafficFactor);

      // 1 tick = 2 simulated minutes (1/30th of an hour)
      const kmPerTick = effectiveSpeedKmh / 30;
      const progressStep = kmPerTick / Math.max(4, currentEdge.distanceKm);

      vehicle.edgeProgress += progressStep;
      vehicle.distanceTraveledKm = Math.round((vehicle.distanceTraveledKm + kmPerTick) * 10) / 10;
      vehicle.fuelPct = Math.max(18, Math.round((vehicle.fuelPct - 0.35) * 10) / 10);
      if (vehicle.fuelPct <= 28) {
        vehicle.fuelPct = 95;
        this.logMessage(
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
          this.completeDelivery(vehicle, order);
        }
      } else {
        vehicle.x = fromNode.x + (toNode.x - fromNode.x) * vehicle.edgeProgress;
        vehicle.y = fromNode.y + (toNode.y - fromNode.y) * vehicle.edgeProgress;
      }
    }
  }

  private rerouteActiveVehicle(
    vehicle: Vehicle,
    order: ReliefOrder,
    nodeMap: Map<string, MapNode>
  ): void {
    const hub = this.state.hubs.find((h) => h.id === order.hubId);
    if (!hub) return;

    // Pick anchor node (nearest end of current edge or currentNodeId)
    const nextNodeId = vehicle.routeNodeIds[vehicle.routeIndex + 1] ?? vehicle.currentNodeId;
    const anchorNodeId =
      vehicle.edgeProgress > 0.5 && nodeMap.has(nextNodeId) ? nextNodeId : vehicle.currentNodeId;

    const newRoute = findOptimalRoute(
      anchorNodeId,
      hub.nodeId,
      this.state.nodes,
      this.state.edges,
      vehicle
    );

    if (!newRoute.reachable) {
      vehicle.status = 'IDLE';
      vehicle.assignedOrderId = undefined;
      order.status = 'BLOCKED';
      order.reasoning = `Mid-transit hazard severed all paths for ${vehicle.callsign} toward ${hub.name}.`;
      this.logMessage(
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

    this.logMessage(
      'PATHFINDER-NAV',
      'DISPATCH-FLT',
      'REROUTE_EXEC',
      'warning',
      `Dynamic Reroute: ${vehicle.callsign}`,
      `Hazard detected on active corridor! Pivoted ${vehicle.callsign} onto safe detour via ${newRoute.nodeIds.join(' → ')} (${newRoute.safetyScore}% safety, ETA ${newRoute.etaMinutes}m).`,
      { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
    );
  }

  private completeDelivery(vehicle: Vehicle, order: ReliefOrder): void {
    const hub = this.state.hubs.find((h) => h.id === order.hubId);
    const depot = this.state.depots.find((d) => d.id === order.assignedDepotId);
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
      const hubNode = this.state.nodes.find((n) => n.id === hub.nodeId);
      if (hubNode) {
        vehicle.x = hubNode.x;
        vehicle.y = hubNode.y;
      }
    }

    order.fulfilledQuantity = order.quantity;
    order.status = 'DELIVERED';
    order.deliveredAtTick = this.state.tick;
    order.etaMinutes = 0;

    vehicle.status = 'IDLE';
    vehicle.assignedOrderId = undefined;
    vehicle.cargo = [];
    vehicle.routeNodeIds = [];
    vehicle.routeEdgeIds = [];
    vehicle.routeIndex = 0;
    vehicle.edgeProgress = 0;
    vehicle.totalDeliveries += 1;
    vehicle.fuelPct = Math.min(100, vehicle.fuelPct + 12); // field refueling

    this.logMessage(
      'DISPATCH-FLT',
      'ORCHESTRATOR-CMD',
      'DISPATCH_ORDER',
      'success',
      `Delivered to ${order.hubName}`,
      `${vehicle.callsign} unloaded ${order.quantity} ${meta.unit} of ${meta.label}. Ready for next swarm assignment.`,
      { relatedOrderId: order.id, relatedVehicleId: vehicle.id }
    );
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

  public injectChaosEvent(event: {
    type: 'FLASH_FLOOD' | 'BRIDGE_COLLAPSE' | 'DEMAND_SPIKE' | 'DEPOT_OUTAGE' | 'CLEAR_MANUAL';
    x?: number;
    y?: number;
    edgeId?: string;
    hubId?: string;
    depotId?: string;
  }): SimulationState {
    if (event.type === 'FLASH_FLOOD') {
      const cell: WeatherCell = {
        id: this.nextId('WX'),
        name: `Flash Flood Cell #${this.state.weatherCells.length + 1}`,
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
      this.state.weatherCells.push(cell);
      this.logMessage(
        'SENTINEL-WX',
        'ALL',
        'HAZARD_ALERT',
        'critical',
        `Sudden Flash Flood Spawned`,
        `${cell.name} detected at (${Math.round(cell.x)}, ${Math.round(cell.y)}) with ${cell.rainfallMmHr}mm/hr rainfall.`,
      );
      this.evaluateWeatherImpact(true);
    } else if (event.type === 'BRIDGE_COLLAPSE') {
      const targetEdge =
        this.state.edges.find((e) => e.id === event.edgeId) ??
        this.state.edges.find((e) => e.roadType === 'BRIDGE' && e.status !== 'BLOCKED') ??
        this.state.edges.find((e) => e.roadType !== 'AIR_CORRIDOR' && e.status !== 'BLOCKED');

      if (targetEdge) {
        targetEdge.manuallyBlocked = true;
        targetEdge.status = 'BLOCKED';
        targetEdge.hazardReason = 'Structural Collapse / Washout';
        this.logMessage(
          'SENTINEL-WX',
          'PATHFINDER-NAV',
          'HAZARD_ALERT',
          'critical',
          `Infrastructure Failure: ${targetEdge.from}↔${targetEdge.to}`,
          `Structural collapse reported on segment ${targetEdge.id}. Ground & amphibious traffic prohibited.`,
        );
      }
    } else if (event.type === 'DEMAND_SPIKE') {
      const hub =
        this.state.hubs.find((h) => h.id === event.hubId) ??
        this.state.hubs[Math.floor(Math.random() * this.state.hubs.length)];
      if (hub) {
        hub.priority = 'CRITICAL';
        hub.depletionHoursLeft = Math.min(hub.depletionHoursLeft, 2.0);
        hub.needs.MEDICAL_KITS += 65;
        hub.needs.COLD_CHAIN_MEDS += 30;
        hub.needs.CLEAN_WATER += 90;
        this.logMessage(
          'ORCHESTRATOR-CMD',
          'BROKER-INV',
          'TRIAGE_DECISION',
          'critical',
          `Surge Event at ${hub.name}`,
          `Mass casualty / evacuee surge! Added +65 MED, +30 COLD, +90 H2O to critical triage queue.`
        );
        this.generateOrdersFromHubs();
      }
    } else if (event.type === 'DEPOT_OUTAGE') {
      const depot =
        this.state.depots.find((d) => d.id === event.depotId) ??
        this.state.depots.find((d) => d.online);
      if (depot) {
        depot.online = false;
        this.logMessage(
          'BROKER-INV',
          'ORCHESTRATOR-CMD',
          'INVENTORY_BID',
          'critical',
          `Supplier Offline: ${depot.name}`,
          `Power/road failure knocked ${depot.name} offline. Re-allocating pending orders to backup regional suppliers.`
        );
      }
    } else if (event.type === 'CLEAR_MANUAL') {
      for (const edge of this.state.edges) {
        edge.manuallyBlocked = false;
      }
      for (const depot of this.state.depots) {
        depot.online = true;
      }
      if (this.state.weatherCells.length > 2) {
        this.state.weatherCells = this.state.weatherCells.slice(0, 2);
      }
      this.evaluateWeatherImpact(true);
      this.logMessage(
        'OPERATOR',
        'ALL',
        'SYSTEM',
        'info',
        'Emergency Overrides Cleared',
        'Restored offline depots and cleared manual roadblocks.'
      );
    }

    // Trigger immediate swarm reaction
    const nodeMap = new Map(this.state.nodes.map((n) => [n.id, n]));
    const edgeMap = new Map(this.state.edges.map((e) => [e.id, e]));
    for (const v of this.state.vehicles) {
      if (v.status === 'EN_ROUTE') {
        const remaining = v.routeEdgeIds.slice(v.routeIndex);
        if (remaining.some((eid) => {
          const edge = edgeMap.get(eid);
          return edge && !canVehicleUseEdge(edge, v, false);
        })) {
          const order = this.state.orders.find((o) => o.id === v.assignedOrderId);
          if (order) this.rerouteActiveVehicle(v, order, nodeMap);
        }
      }
    }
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
    const vehicle = this.state.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return this.getState();

    if (action === 'REFUEL') {
      vehicle.fuelPct = 100;
      this.logMessage(
        'OPERATOR',
        'DISPATCH-FLT',
        'SYSTEM',
        'info',
        `Field Refuel: ${vehicle.callsign}`,
        `Emergency fuel pod topped ${vehicle.callsign} to 100%.`,
        { relatedVehicleId: vehicle.id }
      );
    } else if (action === 'RECALL') {
      const depot = this.state.depots.find((d) => d.id === vehicle.homeDepotId) ?? this.state.depots[0];
      if (vehicle.assignedOrderId) {
        const order = this.state.orders.find((o) => o.id === vehicle.assignedOrderId);
        if (order) {
          order.status = 'PENDING_TRIAGE';
          order.assignedVehicleId = undefined;
          order.assignedVehicleCallsign = undefined;
          if (order.assignedDepotId) {
            const d = this.state.depots.find((dep) => dep.id === order.assignedDepotId);
            if (d) d.reserved[order.supply] = Math.max(0, d.reserved[order.supply] - order.quantity);
          }
        }
      }
      if (depot) {
        const homeNode = this.state.nodes.find((n) => n.id === depot.nodeId);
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
      this.logMessage(
        'OPERATOR',
        'DISPATCH-FLT',
        'DISPATCH_ORDER',
        'warning',
        `Recalled ${vehicle.callsign}`,
        `Returned ${vehicle.callsign} to home depot standby and released order for swarm re-triage.`,
        { relatedVehicleId: vehicle.id }
      );
    }

    this.recomputeMetrics(false);
    this.emit();
    return this.getState();
  }

  public analyzeRoute(fromNodeId: string, toNodeId: string, vehicleId?: string) {
    const vehicle =
      this.state.vehicles.find((v) => v.id === vehicleId) ?? this.state.vehicles[0];
    const safeRoute = findOptimalRoute(
      fromNodeId,
      toNodeId,
      this.state.nodes,
      this.state.edges,
      vehicle,
      false
    );
    const directRoute = findOptimalRoute(
      fromNodeId,
      toNodeId,
      this.state.nodes,
      this.state.edges,
      { ...vehicle, canFly: false },
      true
    );
    const uavProfile =
      this.state.vehicles.find((v) => v.canFly) ??
      ({ speedKmh: 125, canFly: true, canTraverseFlood: true } as Vehicle);
    const uavRoute = findOptimalRoute(
      fromNodeId,
      toNodeId,
      this.state.nodes,
      this.state.edges,
      uavProfile,
      false
    );
    const blockedOnDirect = directRoute.edgeIds
      .map((eid) => this.state.edges.find((e) => e.id === eid))
      .filter((e): e is RoadEdge => Boolean(e && e.status === 'BLOCKED'))
      .map((e) => `${e.from}↔${e.to} (${e.hazardReason ?? 'Blocked'})`);

    return {
      vehicleCallsign: vehicle.callsign,
      vehicleType: vehicle.type,
      fromNodeId,
      toNodeId,
      safeRoute,
      directRoute,
      uavRoute,
      blockedOnDirect,
    };
  }

  private recomputeMetrics(recordTelemetry: boolean): void {
    let totalNeededRemaining = 0;
    let totalDelivered = 0;
    let popServed = 0;

    for (const hub of this.state.hubs) {
      const hubRem = Object.values(hub.needs).reduce((a, b) => a + b, 0);
      const hubDel = Object.values(hub.delivered).reduce((a, b) => a + b, 0);
      totalNeededRemaining += hubRem;
      totalDelivered += hubDel;
      const ratio = hubDel + hubRem > 0 ? hubDel / (hubDel + hubRem) : 1;
      popServed += Math.round(hub.population * ratio);
    }

    const totalVolume = totalDelivered + totalNeededRemaining;
    const fulfillmentRatePct = totalVolume > 0 ? Math.round((totalDelivered / totalVolume) * 100) : 100;

    const groundEdges = this.state.edges.filter((e) => e.roadType !== 'AIR_CORRIDOR');
    const blockedEdges = groundEdges.filter((e) => e.status === 'BLOCKED').length;
    const cautionEdges = groundEdges.filter((e) => e.status === 'CAUTION').length;
    const safeRouteIntegrityPct =
      groundEdges.length > 0
        ? Math.round(((groundEdges.length - blockedEdges) / groundEdges.length) * 100)
        : 100;

    const activeOrders = this.state.orders.filter(
      (o) => o.status === 'IN_TRANSIT' || o.status === 'REROUTED'
    );
    const avgEta =
      activeOrders.length > 0
        ? Math.round(
            activeOrders.reduce((s, o) => s + (o.etaMinutes ?? 0), 0) / activeOrders.length
          )
        : 0;

    const avgSafety =
      activeOrders.length > 0
        ? Math.round(
            activeOrders.reduce((s, o) => s + (o.routeSafetyScore ?? 100), 0) / activeOrders.length
          )
        : 100;

    const reroutesExecuted = this.state.orders.reduce((s, o) => s + o.rerouteCount, 0);
    const activeConvoys = this.state.vehicles.filter((v) => v.status === 'EN_ROUTE').length;
    const idleVehicles = this.state.vehicles.filter((v) => v.status === 'IDLE').length;

    this.state.metrics = {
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
      totalPopulation: this.state.hubs.reduce((s, h) => s + h.population, 0),
      agentActionsCount: this.state.metrics.agentActionsCount,
    };

    if (recordTelemetry) {
      this.state.telemetry.push({
        tick: this.state.tick,
        label: this.state.simTimeLabel,
        fulfillmentPct: fulfillmentRatePct,
        activeConvoys,
        blockedRoadsPct:
          groundEdges.length > 0 ? Math.round((blockedEdges / groundEdges.length) * 100) : 0,
        avgSafetyScore: avgSafety,
      });
      if (this.state.telemetry.length > 40) {
        this.state.telemetry.shift();
      }
    }
  }
}
