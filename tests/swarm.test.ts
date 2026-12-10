import { describe, expect, it } from 'vitest';
import { buildScenario, xyToLatLng } from '../shared/scenarios';
import { findOptimalRoute } from '../server/engine/pathfinder';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import { buildDeterministicBriefing } from '../server/engine/aiBriefing';
import { buildSyntheticWeather } from '../server/engine/weatherIntegration';

describe('Hazard-Aware A* Pathfinder', () => {
  it('avoids blocked ground bridges and finds a safe detour', () => {
    const bp = buildScenario('coastal-cyclone');
    const truck = bp.vehicles.find((v) => v.type === 'HEAVY_TRUCK')!;

    // Block primary direct bridge N-J2 -> N-H5
    const bridge = bp.edges.find((e) => e.from === 'N-J2' && e.to === 'N-H5')!;
    bridge.status = 'BLOCKED';
    bridge.hazardReason = 'Flooded Bridge';

    const route = findOptimalRoute('N-D3', 'N-H5', bp.nodes, bp.edges, truck);
    expect(route.reachable).toBe(true);
    expect(route.edgeIds).not.toContain(bridge.id);
    expect(route.nodeIds[0]).toBe('N-D3');
    expect(route.nodeIds[route.nodeIds.length - 1]).toBe('N-H5');
  });

  it('allows Cargo UAVs to fly over AIR_CORRIDOR edges', () => {
    const bp = buildScenario('coastal-cyclone');
    const uav = bp.vehicles.find((v) => v.canFly)!;

    const route = findOptimalRoute('N-D4', 'N-H1', bp.nodes, bp.edges, uav);
    expect(route.reachable).toBe(true);
    expect(route.edgeIds).toContain('E-AIR2');
    expect(route.safetyScore).toBe(100);
  });
});

describe('SwarmSimulationEngine', () => {
  it('triages critical hubs, dispatches convoys, and completes deliveries over time', () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const init = engine.getState();

    expect(init.orders.length).toBeGreaterThan(0);
    expect(init.metrics.activeConvoys).toBeGreaterThan(0);
    expect(init.messages.some((m) => m.from === 'DISPATCH-FLT')).toBe(true);

    // Advance simulation until deliveries occur
    engine.step(40);
    const after = engine.getState();
    expect(after.metrics.totalUnitsDelivered).toBeGreaterThan(0);
    expect(after.metrics.fulfillmentRatePct).toBeGreaterThan(0);
  });

  it('dynamically reroutes active convoys when a bridge collapses mid-transit', () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const state = engine.getState();
    const activeVehicle = state.vehicles.find(
      (v) => v.status === 'EN_ROUTE' && !v.canFly && v.routeEdgeIds.length > 0
    );
    expect(activeVehicle).toBeDefined();

    const edgeAhead = activeVehicle!.routeEdgeIds[activeVehicle!.routeIndex];
    const updated = engine.injectChaosEvent({ type: 'BRIDGE_COLLAPSE', edgeId: edgeAhead });

    expect(updated.messages.some((m) => m.from === 'SENTINEL-WX' && m.severity === 'critical')).toBe(true);
    const reroutedMsg = updated.messages.find((m) => m.type === 'REROUTE_EXEC');
    expect(reroutedMsg).toBeDefined();
  });

  it('supports Supervised Human-in-the-Loop approvals', () => {
    const engine = new SwarmSimulationEngine('mountain-seismic');
    engine.setAutonomyMode('SUPERVISED');
    engine.createManualOrder({
      hubId: 'HUB-1',
      supply: 'COLD_CHAIN_MEDS',
      quantity: 20,
      priority: 'CRITICAL',
    });

    const state = engine.getState();
    if (state.pendingDecisions.length > 0) {
      const decId = state.pendingDecisions[0].id;
      const afterApprove = engine.approveDecision(decId);
      expect(afterApprove.pendingDecisions.find((d) => d.id === decId)).toBeUndefined();
    }
  });

  it('synthesizes an executive tactical briefing from live state', () => {
    const engine = new SwarmSimulationEngine('urban-grid-collapse');
    engine.step(5);
    const briefing = buildDeterministicBriefing(engine.getState(), 'Which hospitals need supplies?');
    expect(briefing.mode).toBe('SWARM_SYNTHESIS');
    expect(briefing.headline.length).toBeGreaterThan(10);
    expect(briefing.risks.length).toBeGreaterThan(0);
  });

  it('supports depot/corridor toggles, vehicle recall/refuel, and live weather sync', () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const init = engine.getState();

    // Geo projection sanity check
    const [lat, lng] = xyToLatLng(500, 320, init.geoAnchor);
    expect(lat).toBeCloseTo(init.geoAnchor.lat, 2);
    expect(lng).toBeCloseTo(init.geoAnchor.lng, 2);

    // Depot toggle offline/online
    const depId = init.depots[0].id;
    const afterOff = engine.toggleDepot(depId);
    expect(afterOff.depots.find((d) => d.id === depId)?.online).toBe(false);
    const afterOn = engine.toggleDepot(depId);
    expect(afterOn.depots.find((d) => d.id === depId)?.online).toBe(true);

    // Edge toggle collapse & reopen
    const edgeId = 'E-1';
    const collapsed = engine.toggleEdge(edgeId);
    expect(collapsed.edges.find((e) => e.id === edgeId)?.status).toBe('BLOCKED');
    const reopened = engine.toggleEdge(edgeId);
    expect(reopened.edges.find((e) => e.id === edgeId)?.status).toBe('OPEN');

    // Vehicle refuel & recall
    const enRouteVeh = reopened.vehicles.find((v) => v.status === 'EN_ROUTE');
    if (enRouteVeh) {
      const refueled = engine.vehicleAction(enRouteVeh.id, 'REFUEL');
      expect(refueled.vehicles.find((v) => v.id === enRouteVeh.id)?.fuelPct).toBe(100);
      const recalled = engine.vehicleAction(enRouteVeh.id, 'RECALL');
      expect(recalled.vehicles.find((v) => v.id === enRouteVeh.id)?.status).toBe('IDLE');
    }

    // Live weather calibration
    const wx = buildSyntheticWeather(init.geoAnchor);
    wx.source = 'OPEN_METEO_API';
    wx.windGustsKmh = 140;
    const synced = engine.applyLiveWeather(wx);
    expect(synced.liveWeather.source).toBe('OPEN_METEO_API');
    expect(synced.liveWeather.windGustsKmh).toBe(140);
    expect(synced.liveWeather.hourlyForecast.length).toBeGreaterThan(0);
  });

  it('supports 4th river-dam-breach scenario, split-orders, and route comparison analyzer', () => {
    const engine = new SwarmSimulationEngine('river-dam-breach');
    const st = engine.getState();
    expect(st.scenarioId).toBe('river-dam-breach');
    expect(st.hubs.length).toBe(5);
    expect(st.vehicles.length).toBe(9);

    // Split order test: request large quantity exceeding single vehicle capacity
    const beforeCount = st.orders.length;
    const afterOrder = engine.createManualOrder({
      hubId: 'HUB-1',
      supply: 'CLEAN_WATER',
      quantity: 140,
      priority: 'CRITICAL',
    });
    expect(afterOrder.orders.length).toBeGreaterThan(beforeCount);

    // Route comparison analyzer
    const analysis = engine.analyzeRoute('N-D4', 'N-H1', 'VEH-1');
    expect(analysis.directRoute.reachable).toBe(true);
    expect(analysis.uavRoute.reachable).toBe(true);
  });

  it('records rolling timeline replay frames and supports Euclidean OSRM fallback', async () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    engine.step(4);
    const frames = engine.getReplayFrames();
    expect(frames.length).toBeGreaterThanOrEqual(5);
    expect(frames[frames.length - 1].tick).toBe(4);
    expect(frames[0].vehicles.length).toBeGreaterThan(0);

    const { buildEuclideanGeometry } = await import('../server/engine/osrmIntegration');
    const st = engine.getState();
    const geom = buildEuclideanGeometry(st.nodes[0], st.nodes[1], st.geoAnchor);
    expect(geom.source).toBe('EUCLIDEAN_FALLBACK');
    expect(geom.coordinates.length).toBe(2);
    expect(geom.distanceKm).toBeGreaterThan(0);
  });
});
